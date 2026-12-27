import { renderMarkdown } from './markdown.js?v=20261226p9';
import { extractReadingContent, extractSection } from './documents.js?v=20261226p9';
import { shelf, navigation, sidebarBooks, bookHeader, empty, progress, href, viewNames, tabViews, docSubTabs, docSubs, summaryCoverage, tocChapters } from './views.js?v=20261226p9';
import { controls, enhanceDocument, applyTypography, applyReaderFont, applyUiFont, applyUiTypography, applyReaderIndent, readPreference, writePreference, configurePreferenceScope, clearPreferences, TYPOGRAPHY } from './reader.js?v=20261226p9';
import { settingsRail, workspacePanel, typographyPanel, workspaceFooter, settingsHead, clientPreferences, editablePayload, chipHtml, addButtonHtml } from './settings.js?v=20261226p9';
import { reportView, reportLoading } from './report.js?v=20261226p9';

const q=selector=>document.querySelector(selector);
let snapshot={projects:[],warnings:[],version:''},current=null,requestNumber=0,controller=null,events=null,refreshPromise=null;
let restoreScroll=true;
/* 站内点链接跳转（翻章/目录/页签）一律从页顶开始；只有刷新、后退、直接改 URL 才恢复阅读位置 */
let landedViaClick=false;
let shelfPage=1;
let catalogEpoch=0,refreshQueued=false,switchingWorkspace=false;
const chapterPrefetchCache=new Map();
let reconnectTimer=null;
const progressFilters=new Map();
const progressPages=new Map();
const progressOrders=new Map();
let lastChanges={projects:new Set(),docs:new Map()};
let mTocState={page:1,order:'asc',tab:'chapters'};
const bookmarksCache=new Map();
let pendingScrollRatio=null;
let pendingLandLastPage=false;
const READ_WPM=400;
let lastBmId='',bmToastTimer=null,editingBmId='',lastActiveAt=Date.now();
const todayKey=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
function recordReadChapter(projectId,chapterId){
  if(!projectId||!chapterId)return;
  try{
    const ck=`novel-workbench:readChapters:${projectId}`;
    const list=JSON.parse(localStorage.getItem(ck)||'[]');
    if(Array.isArray(list)&&!list.includes(chapterId)){list.push(chapterId);localStorage.setItem(ck,JSON.stringify(list));}
    const sk=`novel-workbench:readStats:${todayKey()}`;
    const st=JSON.parse(localStorage.getItem(sk)||'{"seconds":0,"chapters":[]}');
    const token=`${projectId}:${chapterId}`;
    const chs=Array.isArray(st.chapters)?st.chapters:[];
    if(!chs.includes(token)){chs.push(token);localStorage.setItem(sk,JSON.stringify({seconds:Number(st.seconds)||0,chapters:chs}));}
  }catch{}
}
function updateChapterEta(){
  const etaEl=q('#m-ch-eta');
  if(!etaEl)return;
  const r=route(),project=snapshot.projects.find(p=>p.id===r?.id);
  const ch=project?.chapters.find(c=>c.id===current?.chapterId);
  const wc=Number(ch?.actualWordCount||0);
  if(!(wc>0)){etaEl.textContent='';return;}
  const totalMin=Math.max(1,Math.round(wc/READ_WPM));
  const remainMin=Math.max(0,Math.ceil(totalMin*(1-getCurrentReadRatio())));
  etaEl.textContent=`本章约 ${totalMin} 分钟 · 剩约 ${remainMin} 分钟`;
}
function hideBmToast(){
  clearTimeout(bmToastTimer);bmToastTimer=null;
  q('#m-bm-toast')?.setAttribute('hidden','');
}
function closeQuickNote(){
  q('#m-bm-note-bar')?.setAttribute('hidden','');
}
function showBmToast(bmId){
  lastBmId=bmId||'';
  const toast=q('#m-bm-toast');
  if(!toast)return;
  toast.removeAttribute('hidden');
  clearTimeout(bmToastTimer);
  bmToastTimer=setTimeout(()=>toast.setAttribute('hidden',''),2800);
}
async function saveBmNote(bmId,note){
  const r=route();
  if(!r||!bmId)return false;
  try{
    const data=await api(`/api/studio/projects/${r.id}/bookmarks`,{
      method:'POST',
      headers:{'Content-Type':'application/json','X-Workbench-Token':snapshot.sessionToken},
      body:JSON.stringify({action:'note',id:bmId,note:String(note||'').trim()}),
    });
    bookmarksCache.set(r.id,Array.isArray(data?.bookmarks)?data.bookmarks:[]);
    syncBookmarkUi();
    return true;
  }catch(err){
    alert(err.message||'备注保存失败');
    return false;
  }
}
const pagedState={active:false,mode:'scroll',page:0,total:1,stride:390,pageW:350,coverEl:null,coverDir:0,animating:false,timer:null};
const getPageMode=()=>{const m=readPreference('pageMode','scroll');return TYPOGRAPHY.pageMode.values.includes(m)?m:'scroll';};
function getCurrentReadRatio(){
  if(pagedState.active)return pagedState.total>1?pagedState.page/(pagedState.total-1):0;
  const max=document.documentElement.scrollHeight-innerHeight;
  return max>0?Math.min(1,Math.max(0,scrollY/max)):0;
}
function clearCoverLayer(){
  clearTimeout(pagedState.timer);pagedState.timer=null;
  pagedState.coverEl?.remove();pagedState.coverEl=null;
  pagedState.coverDir=0;pagedState.animating=false;
}
function updatePagedFooter(){
  const pctEl=q('#m-scroll-pct');
  if(!pctEl)return;
  if(pagedState.active){
    const pct=pagedState.total>1?Math.round((pagedState.page/(pagedState.total-1))*100):100;
    pctEl.textContent=`${pagedState.page+1}/${pagedState.total}页 · ${pct}%`;
  } else {
    const max=document.documentElement.scrollHeight-innerHeight;
    const pct=max>0?Math.min(100,Math.max(0,scrollY/max*100)):0;
    pctEl.textContent=`${pct.toFixed(1)}%`;
  }
  updateChapterEta();
}
function applyMdTransform(page,extraDx=0,animate=false){
  const md=q('#content.reading .markdown');
  if(!md)return;
  md.classList.toggle('is-animating',animate);
  const x=-page*pagedState.stride+extraDx;
  md.style.transform=`translate3d(${x}px,0,0)`;
}
function measurePagedLayout(keepRatio=null){
  const md=q('#content.reading .markdown');
  if(!md||!pagedState.active)return;
  const gap=40,pad=20;
  const vw=innerWidth||390;
  const pageW=Math.max(240,vw-pad*2);
  pagedState.pageW=pageW;
  pagedState.stride=pageW+gap;
  md.style.columnWidth=`${pageW}px`;
  md.style.columnGap=`${gap}px`;
  md.classList.remove('is-animating');
  md.style.transform='translate3d(0,0,0)';
  // Use last rendered element rect + scrollWidth for cross-browser exact column count
  const mdRect=md.getBoundingClientRect();
  let maxRight=md.scrollWidth;
  const children=md.children;
  if(children.length){
    const lastRect=children[children.length-1].getBoundingClientRect();
    maxRight=Math.max(maxRight,lastRect.right-mdRect.left+pad);
  }
  pagedState.total=Math.max(1,Math.ceil((maxRight-10)/pagedState.stride));
  if(keepRatio!==null)pagedState.page=Math.round(Math.min(1,Math.max(0,keepRatio))*(pagedState.total-1));
  pagedState.page=Math.max(0,Math.min(pagedState.total-1,pagedState.page));
  applyMdTransform(pagedState.page,0,false);
  updatePagedFooter();
}
function syncPagedMode(inRead,ratioOverride=null){
  const mode=getPageMode();
  const shouldPage=Boolean(inRead&&isMobileReader()&&mode!=='scroll');
  const prevRatio=ratioOverride!==null?ratioOverride:getCurrentReadRatio();
  clearCoverLayer();
  pagedState.mode=mode;
  pagedState.active=shouldPage;
  document.documentElement.classList.toggle('reader-paged',shouldPage);
  document.querySelectorAll('[data-m-pagemode]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.mPagemode===mode)));
  const md=q('#content.reading .markdown');
  if(!shouldPage){
    if(md){md.style.columnWidth='';md.style.columnGap='';md.style.transform='';md.classList.remove('is-animating');}
    if(inRead&&ratioOverride!==null){
      requestAnimationFrame(()=>{const max=document.documentElement.scrollHeight-innerHeight;scrollTo(0,Math.round(Math.max(0,max)*ratioOverride));updatePagedFooter();});
    } else if(inRead){
      updatePagedFooter();
    }
    return;
  }
  scrollTo(0,0);
  if(pendingLandLastPage){
    pendingLandLastPage=false;
    requestAnimationFrame(()=>{measurePagedLayout(1);});
  } else {
    requestAnimationFrame(()=>{measurePagedLayout(prevRatio);});
  }
}
function spawnCoverLayer(displayPage,startX){
  clearCoverLayer();
  const md=q('#content.reading .markdown');
  if(!md)return null;
  const layer=document.createElement('div');
  layer.className='m-cover-layer';
  const clone=md.cloneNode(true);
  clone.classList.remove('is-animating');
  clone.style.transform=`translate3d(${-displayPage*pagedState.stride}px,0,0)`;
  layer.appendChild(clone);
  layer.style.transform=typeof startX==='string'?`translate3d(${startX},0,0)`:`translate3d(${startX}px,0,0)`;
  document.body.appendChild(layer);
  pagedState.coverEl=layer;
  return layer;
}
function jumpAdjacentChapter(dir){
  const r=route(),project=snapshot.projects.find(p=>p.id===r?.id);
  if(!project)return false;
  const avail=project.chapters.filter(c=>c.exists);
  const idx=avail.findIndex(c=>c.id===current?.chapterId);
  if(idx<0)return false;
  const next=avail[idx+dir];
  if(!next)return false;
  if(dir<0)pendingLandLastPage=true;
  landedViaClick=true;
  location.hash=href(r.id,'read',next.id);
  return true;
}
function stepPage(dir){
  if(!pagedState.active||pagedState.animating)return;
  const target=pagedState.page+dir;
  if(target<0){jumpAdjacentChapter(-1);return;}
  if(target>=pagedState.total){jumpAdjacentChapter(1);return;}
  if(pagedState.mode==='none'){
    pagedState.page=target;
    applyMdTransform(target,0,false);
    updatePagedFooter();
    return;
  }
  if(pagedState.mode==='cover'){
    pagedState.animating=true;
    if(dir>0){
      const layer=spawnCoverLayer(pagedState.page,0);
      applyMdTransform(target,0,false);
      requestAnimationFrame(()=>{
        if(!layer)return;
        layer.classList.add('is-animating');
        layer.style.transform='translate3d(-105%,0,0)';
      });
      pagedState.page=target;
      updatePagedFooter();
      pagedState.timer=setTimeout(clearCoverLayer,270);
    } else {
      const layer=spawnCoverLayer(target,'-102%');
      requestAnimationFrame(()=>{
        if(!layer)return;
        layer.classList.add('is-animating');
        layer.style.transform='translate3d(0,0,0)';
      });
      pagedState.page=target;
      updatePagedFooter();
      pagedState.timer=setTimeout(()=>{applyMdTransform(target,0,false);clearCoverLayer();},270);
    }
    return;
  }
  pagedState.animating=true;
  pagedState.page=target;
  applyMdTransform(target,0,true);
  updatePagedFooter();
  pagedState.timer=setTimeout(()=>{pagedState.animating=false;q('#content.reading .markdown')?.classList.remove('is-animating');},250);
}
async function loadBookmarks(projectId){
  try{
    const data=await api(`/api/studio/projects/${projectId}/bookmarks`);
    bookmarksCache.set(projectId,Array.isArray(data?.bookmarks)?data.bookmarks:[]);
  }catch{
    if(!bookmarksCache.has(projectId))bookmarksCache.set(projectId,[]);
  }
  syncBookmarkUi();
}
function syncBookmarkUi(){
  const r=route();
  const list=r?bookmarksCache.get(r.id)||[]:[];
  const curCount=current?.chapterId?list.filter(b=>b.chapterId===current.chapterId).length:0;
  const btn=q('#m-bm-btn'),lbl=q('#m-bm-label'),cnt=q('#m-bm-count');
  if(btn)btn.setAttribute('aria-pressed',String(curCount>0));
  if(lbl)lbl.textContent=curCount>1?`已标${curCount}`:(curCount===1?'已标':'书签');
  if(cnt)cnt.textContent=list.length?` ${list.length}`:'';
}
function captureViewportExcerpt(){
  const paras=[...document.querySelectorAll('#content.reading p')];
  if(pagedState.active){
    const hit=paras.find(p=>{const rc=p.getBoundingClientRect();return rc.right>20&&rc.left<innerWidth-10;});
    return (hit?.textContent||'').trim().slice(0,60);
  }
  const hit=paras.find(p=>p.getBoundingClientRect().bottom>60);
  return (hit?.textContent||'').trim().slice(0,60);
}
async function toggleBookmark(){
  const r=route(),project=snapshot.projects.find(p=>p.id===r?.id);
  const ch=project?.chapters.find(c=>c.id===current?.chapterId);
  if(!project||!ch)return;
  const ratio=getCurrentReadRatio();
  try{
    const payload={action:'add',chapterId:ch.id,chapterNumber:ch.number,title:ch.title,scrollRatio:ratio,excerpt:captureViewportExcerpt()};
    const data=await api(`/api/studio/projects/${r.id}/bookmarks`,{
      method:'POST',
      headers:{'Content-Type':'application/json','X-Workbench-Token':snapshot.sessionToken},
      body:JSON.stringify(payload),
    });
    bookmarksCache.set(r.id,Array.isArray(data?.bookmarks)?data.bookmarks:[]);
    syncBookmarkUi();
    showBmToast(data?.item?.id||'');
    if(q('#m-toc-sheet:not([hidden])')&&mTocState.tab==='bookmarks')renderMobileToc();
  }catch(err){
    alert(err.message||'书签保存失败');
  }
}
const isMobileReader=()=>matchMedia('(max-width:640px)').matches;
function progressPage(project,changedDocs=null){
  const mark=readPreference('lastRead',null);
  return progress(project,progressFilters.get(project.id)||'all',changedDocs,progressPages.get(project.id)||1,50,mark&&mark.projectId===project.id?mark.chapterId:null,progressOrders.get(project.id)||'asc');
}
/* 首次进入进度页时把分页定位到「上次读到」那一章，让标记看得见 */
function locateProgressPage(project){
  const mark=readPreference('lastRead',null);
  if(!mark||mark.projectId!==project.id||progressFilters.get(project.id)&&progressFilters.get(project.id)!=='all')return;
  const list=(progressOrders.get(project.id)||'asc')==='desc'?[...project.chapters].reverse():project.chapters;
  const index=list.findIndex(c=>c.id===mark.chapterId);
  if(index>=0)progressPages.set(project.id,Math.floor(index/50)+1);
}
function closeMobileSheets(){
  q('#m-type-sheet')?.setAttribute('hidden','');
  q('#m-toc-sheet')?.setAttribute('hidden','');
  q('#m-sheet-backdrop')?.setAttribute('hidden','');
  q('#m-ch-preview')?.setAttribute('hidden','');
  editingBmId='';
  document.documentElement.classList.remove('m-sheet-open');
}
function syncImmersiveChrome(inRead){
  const active=Boolean(inRead&&isMobileReader());
  document.documentElement.classList.toggle('reader-immersive',active);
  if(!active){
    document.documentElement.classList.remove('reader-chrome-open','reader-paged');
    clearCoverLayer();
    pagedState.active=false;
    closeMobileSheets();
  }
}
function syncMobileThemeState(){
  const appearance=document.documentElement.dataset.appearance||'paper';
  document.querySelectorAll('[data-m-theme]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.mTheme===appearance)));
  const nightLbl=q('#m-night-label');
  if(nightLbl)nightLbl.textContent=appearance==='dark'?'日间':'夜间';
  const fv=q('#m-font-val');
  if(fv)fv.textContent=String(readPreference('fontSize',TYPOGRAPHY.fontSize.default));
  const lh=Number(readPreference('lineHeight',TYPOGRAPHY.lineHeight.default));
  document.querySelectorAll('[data-m-leading]').forEach(btn=>btn.setAttribute('aria-pressed',String(Math.abs(lh-Number(btn.dataset.mLeading))<0.08)));
  const pm=getPageMode();
  document.querySelectorAll('[data-m-pagemode]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.mPagemode===pm)));
}
function renderMobileToc(){
  const r=route(),project=snapshot.projects.find(p=>p.id===r?.id);
  const body=q('#m-toc-body'),pager=q('#m-toc-pager');
  if(!project||!body||!pager)return;
  document.querySelectorAll('[data-m-toc-tab]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.mTocTab===mTocState.tab)));
  const locateBtn=q('[data-m-act="toc-locate"]'),orderBtn=q('[data-m-act="toc-order"]');
  if(mTocState.tab==='bookmarks'){
    if(locateBtn)locateBtn.hidden=true;
    if(orderBtn)orderBtn.hidden=true;
    const list=bookmarksCache.get(r.id)||[];
    const esc=s=>String(s||'').replace(/[<>&"]/g,ch=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[ch]));
    body.innerHTML=list.length
      ?list.map(b=>`<div class="m-bm-item"><a class="m-bm-link" href="${href(project.id,'read',b.chapterId)}" data-bm-ratio="${b.scrollRatio??0}"><div class="m-bm-top"><strong>第${b.chapterNumber??'?'}章 ${esc(b.title)}</strong><span>${Math.round((b.scrollRatio||0)*100)}%</span></div>${b.excerpt?`<p class="m-bm-excerpt">${esc(b.excerpt)}</p>`:''}${b.note?`<p class="m-bm-note">${esc(b.note)}</p>`:''}</a><span class="m-bm-acts"><button type="button" class="m-bm-note-btn" data-m-bm-edit="${esc(b.id)}">备注</button><button type="button" class="m-bm-del" data-m-bm-del="${esc(b.id)}" aria-label="删除书签">×</button></span>${editingBmId===b.id?`<div class="m-bm-edit"><textarea id="m-bm-edit-ta" maxlength="200" placeholder="写一句短备注（留空保存即清空）">${esc(b.note||'')}</textarea><div class="m-bm-edit-acts"><button type="button" class="ghost-btn" data-m-bm-cancel="1">取消</button><button type="button" class="m-bm-edit-save" data-m-bm-save="${esc(b.id)}">保存</button></div></div>`:''}</div>`).join('')
      :'<p class="m-bm-empty">还没有书签，阅读时轻点屏幕中部点「书签」即可保存进度（同一章可标记多处）。</p>';
    pager.innerHTML='';
    return;
  }
  if(locateBtn)locateBtn.hidden=false;
  if(orderBtn)orderBtn.hidden=false;
  const available=project.chapters.filter(c=>c.exists);
  const ordered=mTocState.order==='desc'?[...available].reverse():available;
  const size=50,pages=Math.max(1,Math.ceil(ordered.length/size));
  mTocState.page=Math.max(1,Math.min(pages,mTocState.page));
  const slice=ordered.slice((mTocState.page-1)*size,mTocState.page*size);
  if(orderBtn)orderBtn.textContent=mTocState.order==='desc'?'正序':'倒序';
  body.innerHTML=slice.map(c=>`<a class="m-toc-row${c.id===current?.chapterId?' current':''}" href="${href(project.id,'read',c.id)}"><span class="m-toc-num">第${c.number??'?'}章</span><span class="m-toc-name">${c.title.replace(/[<>&"]/g,ch=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[ch]))}</span>${c.actualWordCount?`<span class="m-toc-wc">${c.actualWordCount}字</span>`:''}</a>`).join('');
  pager.innerHTML=pages>1?`<button type="button" class="ghost-btn" data-m-toc-page="${mTocState.page-1}" ${mTocState.page===1?'disabled':''}>上一页</button><span>第 ${mTocState.page} / ${pages} 页</span><button type="button" class="ghost-btn" data-m-toc-page="${mTocState.page+1}" ${mTocState.page===pages?'disabled':''}>下一页</button>`:'';
}

/* 明暗/护眼纸色（light/dark/paper/ivory/wheat/sage）；首次访问跟随系统偏好 */
function applyAppearance(){
  let appearance=readPreference('appearance',null);
  if(!TYPOGRAPHY.appearance.values.includes(appearance))appearance=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
  document.documentElement.dataset.appearance=appearance;
  q('#appearance-toggle')?.classList.toggle('is-dark',appearance==='dark');
  document.querySelectorAll('[data-appearance-choice]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.appearanceChoice===appearance)));
  syncMobileThemeState();
}
function toggleAppearance(){
  const cur=document.documentElement.dataset.appearance;
  let next='dark';
  if(cur==='dark'){
    const prev=readPreference('lastLightTheme','paper');
    next=prev&&prev!=='dark'&&TYPOGRAPHY.appearance.values.includes(prev)?prev:'paper';
  } else {
    writePreference('lastLightTheme',cur);
  }
  writePreference('appearance',next);applyAppearance();
}
function workspaceInfo(){
  q('.ws-path').textContent=snapshot.workspace||'';
  const stored=readPreference('recentWorkspaces',[]),prior=Array.isArray(stored)?stored.filter(p=>typeof p==='string'):[];
  const recent=[...new Set([snapshot.workspace,...prior].filter(Boolean))].slice(0,8);writePreference('recentWorkspaces',recent);
  q('#recent-workspaces').replaceChildren(...recent.map(path=>{const button=document.createElement('button');button.dataset.recentWorkspace=path;button.textContent=path;return button;}));
}
function route() {
  try {
    const match=location.hash.match(/^#\/projects\/([^/]+)\/([^/]+)(?:\/([^/]+))?$/);
    if(!match)return null;
    const id=decodeURIComponent(match[1]),raw=decodeURIComponent(match[2]),third=match[3]?decodeURIComponent(match[3]):undefined;
    /* 旧版视图链接（大纲/人物/摘要等）一次性映射到创作资料汇总的对应子页 */
    if(docSubs.includes(raw))return {id,view:'docs',doc:raw,sub:raw};
    const view=Object.hasOwn(viewNames,raw)?raw:'progress';
    const sub=view==='docs'?(docSubs.includes(third)?third:'people'):null;
    return {id,view,doc:third,sub};
  }catch{return null;}
}
async function api(url,{signal,method='GET',headers,body}={}) {
  const response=await fetch(url,{signal,method,headers,body});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||'读取失败，请重试。');
  return data;
}
function lastReading(){
  const rec=readPreference('lastRead',null);
  if(rec&&typeof rec==='object'){
    const p=snapshot.projects.find(x=>x.id===rec.projectId);
    const c=p?.chapters.find(c=>c.id===rec.chapterId&&c.exists);
    if(p&&c)return {project:p,chapter:c,href:href(p.id,'read',c.id),remembered:true};
  }
  const p=snapshot.projects[0];
  if(!p)return null;
  const c=p.chapters.find(c=>c.exists);
  return c?{project:p,chapter:c,href:href(p.id,'read',c.id),remembered:false}:null;
}
function shell(project,r) {
  const inBook=!!project,view=r?.view;
  q('#book-list').innerHTML=sidebarBooks(snapshot.projects,project?.id,view||'progress');
  q('#book-header').hidden=!inBook;
  if(inBook)q('#book-header').innerHTML=bookHeader(project);
  q('#navigation').hidden=!inBook;
  if(inBook)q('#navigation').innerHTML=navigation(project,view);
  q('#doc-tabs').hidden=!(inBook&&view==='docs');
  if(inBook&&view==='docs')q('#doc-tabs').innerHTML=docSubTabs.map(([key,label])=>`<a class="doc-tab" href="${href(project.id,'docs',key)}"${key===r.sub?' aria-current="true"':''}>${label}</a>`).join('');
  q('#mobile-tabs').hidden=!inBook;
  if(inBook)q('#mobile-tabs').innerHTML=navigation(project,view);
  q('#project-notices').textContent=project?.warnings.join(' ')||'';
  document.title=project?`${project.title} · 小说书房`:'工作区作品 · 小说书房';
}
function setReload(value) {q('#doc-updated').hidden=!value;}
function saveScroll(){if(current?.key)writePreference('position:'+current.key,window.scrollY);}
function restorePosition(key,go=true) {
  if(!go)return;
  requestAnimationFrame(()=>{if((current?.key||location.hash)===key)scrollTo(0,Number(readPreference('position:'+key,0))||0);});
}
function patchReaderFrame(frame){
  const content=q('#content');
  const tmp=document.createElement('div');
  tmp.innerHTML=frame.top;
  const oldRail=content.querySelector('.inkbar.rail');
  const newRail=tmp.querySelector('.inkbar.rail');
  if(oldRail&&newRail){
    const oldCells=oldRail.querySelectorAll('.cell');
    const newCells=newRail.querySelectorAll('.cell');
    if(oldCells.length===newCells.length){
      oldCells.forEach((cell,i)=>{
        const next=newCells[i];
        const isCur=next.hasAttribute('data-current');
        if(cell.hasAttribute('data-current')!==isCur){
          if(isCur)cell.setAttribute('data-current','');
          else cell.removeAttribute('data-current');
        }
        for(const attr of ['data-state','title','aria-label','href']){
          const val=next.getAttribute(attr);
          if(val===null)cell.removeAttribute(attr);
          else if(cell.getAttribute(attr)!==val)cell.setAttribute(attr,val);
        }
      });
    } else {
      oldRail.replaceWith(newRail);
    }
  } else if(newRail&&oldRail){
    oldRail.replaceWith(newRail);
  }
  const replaceHtml=(sel)=>{
    const o=content.querySelector(sel),n=tmp.querySelector(sel);
    if(o&&n)o.innerHTML=n.innerHTML;
  };
  const oldPos=content.querySelector('.reader-pos'),newPos=tmp.querySelector('.reader-pos');
  if(oldPos&&newPos)oldPos.textContent=newPos.textContent;
  replaceHtml('.m-reader-peek-top');
  replaceHtml('.m-reader-peek-bot');
  replaceHtml('.m-slider-row');
  replaceHtml('.m-toc-tabs');
  const oldEta=content.querySelector('#m-ch-eta'),newEta=tmp.querySelector('#m-ch-eta');
  if(oldEta&&newEta)oldEta.textContent=newEta.textContent;
  const botTmp=document.createElement('div');
  botTmp.innerHTML=frame.bottom;
  const oldPaging=content.querySelector('.chapter-paging'),newPaging=botTmp.querySelector('.chapter-paging');
  if(oldPaging&&newPaging)oldPaging.replaceWith(newPaging);
}
async function display({reload=false}={}) {
  const ticket=++requestNumber;
  const viaClick=landedViaClick;landedViaClick=false;
  controller?.abort();controller=new AbortController();
  const signal=controller.signal,r=route();
  const project=r?snapshot.projects.find(p=>p.id===r.id):null;
  const oldKey=current?.key;
  const sameBookRead=Boolean(project&&r?.view==='read'&&current?.projectId===r.id&&current?.chapterId);
  setReload(false);closeDrawer();closeReadingSettings();
  shell(project,r);
  const willRead=Boolean(project&&r?.view==='read');
  if(!willRead){q('#content').classList.remove('reading');syncImmersiveChrome(false);}
  if(!r){current=null;q('#content').innerHTML=shelf(snapshot.projects,snapshot.warnings,shelfPage,lastReading(),lastChanges.projects);lastChanges={projects:new Set(),docs:new Map()};if(viaClick)scrollTo(0,0);else if(restoreScroll)restorePosition(location.hash);return;}
  if(!project){current=null;q('#content').innerHTML=empty('作品不存在或已被移除','请返回书架，查看当前工作区内的作品。');return;}
  if(r.view==='progress'){current={key:location.hash,projectId:r.id,view:'progress'};const changed=lastChanges.docs.get(r.id)||null;lastChanges={projects:new Set(),docs:new Map()};if(viaClick)locateProgressPage(project);q('#content').innerHTML=progressPage(project,changed);if(viaClick)scrollTo(0,0);return;}
  if(r.view==='report'){
    current={key:location.hash,projectId:r.id};
    lastChanges={projects:new Set(),docs:new Map()};
    clearDocToc();
    q('#content').innerHTML=reportLoading();
    try{
      const data=await api(`/api/projects/${r.id}/analysis`,{signal});
      if(ticket!==requestNumber)return;
      q('#content').innerHTML=reportView(project,data.report);
    }catch(error){
      if(error.name==='AbortError'||ticket!==requestNumber)return;
      q('#content').innerHTML=empty('审读暂不可用',error.message)+'<button id="retry-document" class="ghost-btn">重新读取</button>';
    }
    /* 报告页永远从顶部进入：阅读位置的恢复语义不适用于体检报告 */
    scrollTo(0,0);
    return;
  }
  let chapter=null,docId=r.view;
  const sub=r.sub;
  if(r.view==='read') {
    const preferred=r.doc||readPreference('chapter:'+r.id,null);
    chapter=project.chapters.find(c=>c.id===preferred&&c.exists);
    if(r.doc&&!chapter){current={key:location.hash,projectId:r.id};q('#content').classList.remove('reading');syncImmersiveChrome(false);q('#content').innerHTML=empty('章节不存在或已移除','当前链接对应的章节已不在作品目录中。请从目录重新选择章节。',`<a class="solid-btn" href="${href(r.id,'progress')}">查看本书章节列表</a>`);return;}
    if(!chapter)chapter=project.chapters.find(c=>c.exists);
    if(!chapter){current={key:location.hash,projectId:r.id};q('#content').classList.remove('reading');syncImmersiveChrome(false);q('#content').innerHTML=empty('小说正文尚未生成','章节文件生成后将出现在目录中。你可以先查看大纲、人物与文风资料。');return;}
    if(!r.doc)history.replaceState(null,'',href(r.id,'read',chapter.id));
    writePreference('chapter:'+r.id,chapter.id);
    writePreference('lastRead',{projectId:r.id,chapterId:chapter.id});
    docId=chapter.id;
  }
  if(r.view==='docs')docId=sub==='facts'?'outline':sub==='summaries'?'summary-view':sub;
  const info=docId==='summary-view'?{exists:true,version:project.summaryVersion,fileName:'章节摘要汇总视图'}:chapter||project.documents.find(d=>d.id===docId);
  if(!info?.exists&&!(current?.projectId===r.id&&current?.docId===docId&&current?.version)){
    current={key:location.hash,projectId:r.id,docId};
    const subLabel=r.view==='docs'?(docSubTabs.find(([key])=>key===sub)?.[1]||'资料'):(viewNames[r.view]||'资料');
    q('#content').innerHTML=empty('资料尚未生成',`此作品还没有可读取的${subLabel}资料。文件生成后会自动发现，也可以先查看其他资料。`);
    return;
  }
  const key=location.hash;
  const cacheKey=r.view==='read'&&info?.version?`${r.id}:${docId}:${info.version}`:'';
  try {
    const data=cacheKey&&chapterPrefetchCache.has(cacheKey)?chapterPrefetchCache.get(cacheKey):await api(`/api/projects/${r.id}/documents/${docId}`,{signal});
    if(ticket!==requestNumber)return;
    current={key,projectId:r.id,docId,version:data.version,chapterId:chapter?.id};
    let markdown=data.text,notice='';
    if(r.view==='read'){const extracted=extractReadingContent(markdown);markdown=extracted.markdown.replace(/^(#\s*第)0+(\d+)(章)/,'$1$2$3');notice=extracted.notice;}
    if(sub==='facts'){const section=extractSection(markdown,['设定与事实词典','设定词典']);markdown=section.markdown;if(!section.found)notice='未找到独立词典区，显示完整大纲。';else notice='设定词典包含完整真相，可能涉及剧透。';}
    if(docId==='summary-view'&&!project.summaryCoverage?.available)notice='暂无有效章节摘要，当前文件可能只有模板说明。摘要需要由写作 Agent 收尾保存。';
    function routeForDocument(target) {
      let file=target;try{file=decodeURIComponent(target.split('#')[0]);}catch{return null;}
      file=file.replace(/^\.\//,'');
      const doc=project.documents.find(d=>d.fileName===file&&d.exists);
      if(doc&&viewNames[doc.id])return href(r.id,doc.id);
      const linked=project.chapters.find(c=>c.fileName===file&&c.exists);
      return linked?href(r.id,'read',linked.id):null;
    }
    const rendered=renderMarkdown(markdown,{projectId:r.id,assets:data.assets,routeForDocument});
    const inRead=r.view==='read';
    const frame=controls(project,chapter,inRead);
    if(inRead&&viaClick&&getPageMode()==='scroll'&&pendingScrollRatio===null)scrollTo(0,0);
    const reuseRead=inRead&&sameBookRead&&q('#content.reading .markdown')&&q('#content.reading .inkbar.rail');
    q('#content').classList.toggle('reading',inRead);
    if(reuseRead){
      patchReaderFrame(frame);
    } else {
      const head=(inRead?frame.top:'')+(docId==='summary-view'?summaryCoverage(project):'');
      q('#content').innerHTML=head+'<p id="document-notice" class="muted document-top"></p><article class="markdown"></article>'+(inRead?frame.bottom:'');
    }
    const noticeEl=q('#document-notice');
    noticeEl.textContent=[notice,...data.warnings].filter(Boolean).join(' ');
    noticeEl.hidden=!noticeEl.textContent;
    q('.markdown').innerHTML=rendered;
    const headings=enhanceDocument(q('.markdown'));
    current.headings=headings;
    if(inRead)buildReaderSidebar(project,chapter,headings);
    else if(r.view==='docs'){buildDocTocAside(headings);linkifyChapters(q('.markdown'),project);}
    else clearDocToc();
    applyTypography();applyReaderFont();updateScrollLine();syncImmersiveChrome(inRead);syncMobileThemeState();
    if(inRead){
      document.documentElement.classList.remove('reader-chrome-open');
      hideBmToast();closeQuickNote();
      if(chapter)recordReadChapter(r.id,chapter.id);
      loadBookmarks(r.id);
      updateChapterEta();
      // 静默预取下一章，翻章秒开
      const avail=project.chapters.filter(c=>c.exists);
      const curIdx=avail.findIndex(c=>c.id===chapter?.id);
      const nextCh=curIdx>=0&&curIdx<avail.length-1?avail[curIdx+1]:null;
      if(nextCh&&nextCh.version){
        const nk=`${r.id}:${nextCh.id}:${nextCh.version}`;
        if(!chapterPrefetchCache.has(nk)){
          if(chapterPrefetchCache.size>6)chapterPrefetchCache.delete(chapterPrefetchCache.keys().next().value);
          api(`/api/projects/${r.id}/documents/${nextCh.id}`).then(d=>chapterPrefetchCache.set(nk,d)).catch(()=>{});
        }
      }
      const jumpRatio=pendingScrollRatio;
      pendingScrollRatio=null;
      const mode=getPageMode();
      if(mode!=='scroll'){
        syncPagedMode(true,jumpRatio!==null?jumpRatio:0);
        return;
      }
      syncPagedMode(false,jumpRatio);
      if(jumpRatio!==null)return;
    } else {
      syncPagedMode(false);
    }
    if(reload)scrollTo(0,Number(readPreference('position:'+key,0))||0);
    else if(viaClick)scrollTo(0,0);
    else restorePosition(key,restoreScroll);
  } catch(error) {
    if(error.name==='AbortError'||ticket!==requestNumber)return;
    q('#content').classList.remove('reading');syncImmersiveChrome(false);
    q('#content').innerHTML=empty('资料暂不可读',error.message)+'<button id="retry-document" class="ghost-btn">重新读取</button>';
  }
}
function refresh() {
  if(switchingWorkspace){refreshQueued=true;return refreshPromise||Promise.resolve();}
  if(refreshPromise){refreshQueued=true;return refreshPromise;}
  const epoch=catalogEpoch;
  const pending=(async()=>{
    const updated=await api('/api/projects'),rootChanged=snapshot.workspace&&updated.workspace!==snapshot.workspace;
    if(epoch!==catalogEpoch||switchingWorkspace)return;
    if(rootChanged){saveScroll();controller?.abort();current=null;shelfPage=1;history.replaceState(null,'','#/');configurePreferenceScope(updated.workspace);progressFilters.clear();}
    snapshot=updated;workspaceInfo();
    if(snapshot.restartCommand)q('#restart-command').textContent=snapshot.restartCommand;
    const changed=lastChanges;lastChanges={projects:new Set(),docs:new Map()};
    const r=route();
    if(!r){const y=scrollY;q('#content').innerHTML=shelf(snapshot.projects,snapshot.warnings,shelfPage,lastReading(),changed.projects);scrollTo(0,y);shell(null,null);return;}
    const project=snapshot.projects.find(p=>p.id===r.id);
    if(!project){await display();return;}
    shell(project,r);
    if(r.view==='progress'){q('#content').innerHTML=progressPage(project,changed.docs.get(r.id)||null);return;}
    if(r.view==='report'){
      /* 他书/无关变化不打断读报告；本书确有变化才重算，且保住滚动位置与已展开的参考块 */
      if(current?.projectId===r.id&&!changed.projects.has(r.id)&&!changed.docs.has(r.id))return;
      const y=scrollY,openNotes=new Set([...q('#content').querySelectorAll('details[open]>summary')].map(s=>s.textContent));
      await display();
      scrollTo(0,y);
      for(const d of q('#content').querySelectorAll('details')){const s=d.querySelector('summary');if(s&&openNotes.has(s.textContent))d.open=true;}
      return;
    }
    if(!current?.version){await display();return;}
    const doc=current.docId==='summary-view'?{version:project.summaryVersion}:project.documents.find(d=>d.id===current.docId)||project.chapters.find(c=>c.id===current.docId);
    if(!doc||doc.version!==current.version)setReload(true);
  })().finally(()=>{
    if(refreshPromise===pending)refreshPromise=null;
    if(refreshQueued&&!switchingWorkspace){refreshQueued=false;refresh().catch(()=>{});}
  });
  refreshPromise=pending;return pending;
}
function connect() {
  clearTimeout(reconnectTimer);reconnectTimer=null;
  events?.close();events=new EventSource('/api/events');
  const setStatus=state=>{const el=q('#connection');el.classList.toggle('on',state==='on');el.classList.toggle('off',state==='off');};
  events.onopen=()=>{clearTimeout(reconnectTimer);reconnectTimer=null;setStatus('on');q('#connection .conn-text').textContent='已连接';q('#connection-help').hidden=true;};
  events.onerror=()=>{
    // 手机切后台会挂起 SSE，切回时几百毫秒内自动重连；超过 3.5s 仍未恢复才提示
    if(reconnectTimer)return;
    reconnectTimer=setTimeout(()=>{reconnectTimer=null;setStatus('off');q('#connection .conn-text').textContent='重连中';q('#connection-help').hidden=false;},3500);
  };
  events.addEventListener('catalog',event=>{
    try{
      const value=JSON.parse(event.data);
      const incoming={
        projects:Array.isArray(value.changedProjects)?value.changedProjects:[],
        docs:(Array.isArray(value.changedDocuments)?value.changedDocuments:[]).reduce((map,entry)=>{
          if(typeof entry!=='string')return map;
          const at=entry.indexOf('/');
          if(at<=0)return map;
          const pid=entry.slice(0,at),doc=entry.slice(at+1);
          if(!map.has(pid))map.set(pid,new Set());
          map.get(pid).add(doc);return map;
        },new Map()),
      };
      if(incoming.projects.length||incoming.docs.size){
        const projects=new Set(lastChanges.projects);for(const p of incoming.projects)projects.add(p);
        const docs=new Map(lastChanges.docs);
        for(const[pid,set]of incoming.docs){const merged=docs.get(pid)||new Set();for(const d of set)merged.add(d);docs.set(pid,merged);}
        lastChanges={projects,docs};
      }
      if(value.version!==snapshot.version)refresh().catch(()=>{});
    }catch{/* Invalid notifications never replace readable content. */}
  });
}
/* 阅读右栏（≥1240px 常驻，固定贴右缘）：章节目录 + 文内目录（滚动高亮） */
let tocSpy=null;
function clearDocToc(){
  document.querySelector('.doc-toc')?.remove();
  tocSpy?.disconnect();tocSpy=null;
}
/* 排版弹层收起（含 aria 同步）；refocus=Escape 收起时把焦点还给触发钮 */
function closeReadingSettings(refocus=false){
  const panel=q('#reading-settings');
  if(!panel||panel.hidden)return;
  panel.hidden=true;
  const toggle=q('#settings-toggle');
  toggle?.setAttribute('aria-expanded','false');
  if(refocus)toggle?.focus();
}
function attachTocSpy(aside){
  tocSpy?.disconnect();tocSpy=null;
  const links=new Map();for(const a of aside.querySelectorAll('.toc-head-link'))links.set(a.dataset.tocFor,a);
  const targets=[...links.keys()].map(id=>document.getElementById(id)).filter(Boolean);
  if(!targets.length)return;
  const setCurrent=id=>{for(const[key,a]of links)a.classList.toggle('current',key===id);};
  let currentId=targets[0].id;setCurrent(currentId);
  tocSpy=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting)currentId=entry.target.id;
    setCurrent(currentId);
  },{rootMargin:'-8% 0px -78% 0px'});
  targets.forEach(t=>tocSpy.observe(t));
}
/* 文内目录链接：按标题层级挂 lv2/lv3 类缩进（导轨不动、文字退层级） */
const headLink=h=>{
  const a=document.createElement('a');
  a.href='#'+h.id;a.textContent=h.textContent;
  a.dataset.headingLink='true';a.dataset.tocFor=h.id;
  a.className='toc-head-link'+(h.tagName==='H2'?' lv2':h.tagName==='H3'?' lv3':'');
  return a;
};
function buildReaderSidebar(project,chapter,headings){
  clearDocToc();
  const article=q('.markdown');
  if(!article)return;
  const aside=document.createElement('aside');aside.className='doc-toc';aside.setAttribute('aria-label','阅读目录');
  const label=document.createElement('p');label.className='doc-toc-title';label.textContent='章节目录';aside.append(label);
  const wrap=document.createElement('div');
  wrap.innerHTML=tocChapters(project,chapter?.id||null);
  for(const node of [...wrap.children])aside.append(node);
  if(headings&&headings.length>1){
    const second=document.createElement('p');second.className='doc-toc-title';second.textContent='文内目录';aside.append(second);
    for(const h of headings)aside.append(headLink(h));
  }
  article.after(aside);attachTocSpy(aside);
  aside.querySelector('[aria-current]')?.scrollIntoView({block:'center'});
}
/* 创作资料里的「第N章」字样链到对应正文：摘要/大纲与正文的互通入口 */
function linkifyChapters(container,project){
  const numbers=new Map(project.chapters.filter(c=>c.exists&&Number.isInteger(c.number)).map(c=>[c.number,c]));
  if(!numbers.size)return;
  const walker=document.createTreeWalker(container,NodeFilter.SHOW_TEXT,{
    acceptNode(node){const parent=node.parentElement;return parent&&!parent.closest('a,code,pre,h1,h2,h3,h4,h5,h6')?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;},
  });
  const targets=[];
  for(let node=walker.nextNode();node;node=walker.nextNode())if(/第\s*\d+\s*章/.test(node.nodeValue))targets.push(node);
  for(const node of targets){
    const text=node.nodeValue,fragment=document.createDocumentFragment();
    let last=0,linked=false;
    for(const match of text.matchAll(/第\s*(\d+)\s*章/g)){
      const chapter=numbers.get(Number(match[1]));
      if(!chapter)continue;
      fragment.append(document.createTextNode(text.slice(last,match.index)));
      const anchor=document.createElement('a');
      anchor.href=href(project.id,'read',chapter.id);
      anchor.textContent=match[0];
      anchor.className='chapter-ref';
      fragment.append(anchor);
      last=match.index+match[0].length;linked=true;
    }
    if(!linked)continue;
    fragment.append(document.createTextNode(text.slice(last)));
    node.replaceWith(fragment);
  }
}
/* 创作资料：与正文一致的右侧文内目录 */
function buildDocTocAside(headings){
  clearDocToc();
  const article=q('.markdown');
  if(!article||!headings||headings.length<2)return;
  const aside=document.createElement('aside');aside.className='doc-toc';aside.setAttribute('aria-label','文内目录');
  const label=document.createElement('p');label.className='doc-toc-title';label.textContent='文内目录';aside.append(label);
  for(const h of headings)aside.append(headLink(h));
  article.after(aside);attachTocSpy(aside);
}
/* 侧栏：桌面两字微缩折叠（记忆偏好），窄屏为抽屉 */
function applySidebarCollapsed(){
  const collapsed=innerWidth>=1024&&!!readPreference('sidebarCollapsed',false);
  document.documentElement.classList.toggle('sidebar-collapsed',collapsed);
  const toggle=q('#sidebar-toggle');
  if(toggle){toggle.setAttribute('aria-expanded',String(!collapsed));toggle.setAttribute('aria-label',collapsed?'展开导航':'收起导航');}
  closeDrawer();/* 跨断点 resize 时清掉抽屉残留，避免回窄屏突然弹出 */
}
function openDrawer(){q('#sidebar').classList.add('open');q('#sidebar-backdrop').hidden=false;q('#nav-toggle').setAttribute('aria-expanded','true');q('.brand')?.focus();}
function closeDrawer(returnFocus=false){const sidebar=q('#sidebar');if(!sidebar.classList.contains('open'))return;sidebar.classList.remove('open');q('#sidebar-backdrop').hidden=true;q('#nav-toggle').setAttribute('aria-expanded','false');if(returnFocus)q('#nav-toggle').focus();}
let scrollLineQueued=false,lastScrollPercent=-1;
function updateScrollLine(){
  /* rAF 合帧＋百分比取整不变不写，滚动热路径上避免强制重排 */
  if(scrollLineQueued)return;
  scrollLineQueued=true;
  requestAnimationFrame(()=>{
    scrollLineQueued=false;
    const fill=q('#scroll-line-fill');
    if(!fill){lastScrollPercent=-1;return;}
    const max=document.documentElement.scrollHeight-innerHeight;
    const pct=max>0?Math.min(100,Math.max(0,scrollY/max*100)):0;
    const pctEl=q('#m-scroll-pct');if(pctEl)pctEl.textContent=`${pct.toFixed(1)}%`;
    updateChapterEta();
    const percent=max>0?Math.min(100,Math.max(0,Math.round(scrollY/max*100))):0;
    if(percent!==lastScrollPercent){lastScrollPercent=percent;fill.style.width=percent+'%';}
  });
}
/* ------------------------------------------------------------ 设置窗口 */
const settings={tab:'workspace',draft:null};
function uiState(){
  return {
    uiFont:readPreference('uiFont',TYPOGRAPHY.uiFont.default),
    uiFontSize:Number(readPreference('uiFontSize',TYPOGRAPHY.uiFontSize.default))||TYPOGRAPHY.uiFontSize.default,
    uiLineHeight:Number(readPreference('uiLineHeight',TYPOGRAPHY.uiLineHeight.default))||TYPOGRAPHY.uiLineHeight.default,
    readerFont:readPreference('readerFont',TYPOGRAPHY.readerFont.default),
    fontSize:Number(readPreference('fontSize',TYPOGRAPHY.fontSize.default))||TYPOGRAPHY.fontSize.default,
    lineHeight:Number(readPreference('lineHeight',TYPOGRAPHY.lineHeight.default))||TYPOGRAPHY.lineHeight.default,
    appearance:document.documentElement.dataset.appearance||'light',
    readerIndent:readPreference('readerIndent',TYPOGRAPHY.readerIndent.default)!==false,
  };
}
function renderSettings(){
  const dialog=q('#settings-dialog');
  if(!dialog)return;
  const workspace=settings.tab==='workspace';
  dialog.innerHTML=settingsHead()+`<div class="set-frame">${settingsRail(settings.tab)}<div class="set-panel">${workspace?workspacePanel(settings.draft):typographyPanel(uiState())}</div></div>${workspace?workspaceFooter():''}`;
}
function openSettings(tab='workspace'){
  settings.tab=tab;
  settings.draft=clientPreferences(snapshot.preferences?.preferences??null);
  renderSettings();
  q('#settings-dialog').showModal();
}
function prefsStatus(text){
  const el=q('#settings-dialog [data-prefs-status]');
  if(el)el.textContent=text;
}
async function savePrefs(){
  if(!settings.draft)return;
  prefsStatus('正在保存…');
  try{
    /* 响应与 GET /api/projects 的 preferences 同形（{version,updatedAt,preferences} 包装） */
    const result=await api('/api/preferences',{method:'POST',headers:{'Content-Type':'application/json','X-Workbench-Token':snapshot.sessionToken},body:JSON.stringify(editablePayload(settings.draft))});
    snapshot.preferences=result;
    prefsStatus('已保存');
  }catch(error){prefsStatus(error.message);}
}
function togglePrefChip(button){
  if(!settings.draft)return;
  const key=button.dataset.prefKey,value=button.dataset.prefValue,list=settings.draft[key];
  if(!Array.isArray(list))return;
  const at=list.indexOf(value);
  if(at>=0){
    list.splice(at,1);
    if(button.classList.contains('custom'))button.remove();
    else button.setAttribute('aria-pressed','false');
  } else {
    list.push(value);
    button.setAttribute('aria-pressed','true');
  }
  prefsStatus('有未保存的改动');
}
function beginPrefAdd(addButton){
  const key=addButton.dataset.prefAdd;
  const input=document.createElement('input');
  input.className='chip-input';
  input.dataset.prefInput=key;
  input.placeholder='回车添加，Esc 取消';
  input.setAttribute('aria-label','添加自定义项');
  addButton.replaceWith(input);
  input.focus();
}
const fromHtml=html=>{
  const template=document.createElement('template');
  template.innerHTML=html.trim();
  return template.content.firstElementChild;
};
function commitPrefAdd(input,commit){
  if(!input.isConnected||input.dataset.committed==='1')return;
  input.dataset.committed='1';/* Enter 与 focusout 双触发只结算一次 */
  const key=input.dataset.prefInput;
  const value=(input.value||'').trim();
  const restore=()=>input.replaceWith(fromHtml(addButtonHtml(key)));
  if(!commit||!value||!settings.draft||!Array.isArray(settings.draft[key])){restore();return;}
  if(!settings.draft[key].includes(value)){
    settings.draft[key].push(value);
    input.before(fromHtml(chipHtml(key,value,{custom:true,pressed:true})));
    prefsStatus('有未保存的改动');
  }
  restore();
}
function stepValue(key,delta){
  const rule=TYPOGRAPHY[key];
  const current=Number(readPreference(key,rule.default))||rule.default;
  const step=rule.step||1;
  let next=Math.min(rule.max,Math.max(rule.min,Math.round((current+delta*step)*10)/10));
  writePreference(key,next);
  return next;
}
q('#nav-toggle').addEventListener('click',()=>{q('#sidebar').classList.contains('open')?closeDrawer():openDrawer();});
q('#sidebar-toggle').addEventListener('click',()=>{writePreference('sidebarCollapsed',!document.documentElement.classList.contains('sidebar-collapsed'));applySidebarCollapsed();});
let resizeTimer;
addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{applySidebarCollapsed();const inRead=route()?.view==='read';syncImmersiveChrome(inRead);if(inRead&&pagedState.active)measurePagedLayout(getCurrentReadRatio());},150);});
q('#sidebar-backdrop').addEventListener('click',closeDrawer);
/* 手机端水平跟手翻页引擎（平推 slide / 覆盖 cover，避开屏幕左右 28px 返回手势热区） */
let pDrag=null;
document.addEventListener('touchstart',event=>{
  if(!pagedState.active||pagedState.animating||event.touches.length!==1)return;
  if(q('#m-type-sheet:not([hidden])')||q('#m-toc-sheet:not([hidden])')||q('#studio-drawer:not([hidden])'))return;
  if(event.target.closest?.('.reader-chrome,button,a,input'))return;
  const t=event.touches[0];
  if(t.clientX<28||t.clientX>innerWidth-28)return;
  pDrag={x0:t.clientX,y0:t.clientY,t0:Date.now(),dx:0,locked:false,dir:0};
},{passive:true});
document.addEventListener('touchmove',event=>{
  if(!pDrag||event.touches.length!==1)return;
  const t=event.touches[0];
  const dx=t.clientX-pDrag.x0,dy=t.clientY-pDrag.y0;
  if(!pDrag.locked){
    if(Math.abs(dx)<10&&Math.abs(dy)<10)return;
    if(Math.abs(dy)>Math.abs(dx)*0.95){pDrag=null;return;}
    pDrag.locked=true;
    pDrag.dir=dx<0?1:-1;
    if(pagedState.mode==='none'){
    pagedState.page=target;
    applyMdTransform(target,0,false);
    updatePagedFooter();
    return;
  }
  if(pagedState.mode==='cover'){
      const target=pagedState.page+pDrag.dir;
      if(target>=0&&target<pagedState.total){
        if(pDrag.dir>0){
          spawnCoverLayer(pagedState.page,0);
          applyMdTransform(target,0,false);
        } else {
          spawnCoverLayer(target,'-102%');
        }
        pagedState.coverDir=pDrag.dir;
      }
    }
  }
  pDrag.dx=dx;
  if(pagedState.mode==='none')return;
  if(pagedState.mode==='cover'&&pagedState.coverEl){
    if(pagedState.coverDir>0){
      const clamped=Math.min(0,dx);
      pagedState.coverEl.style.transform=`translate3d(${clamped}px,0,0)`;
    } else if(pagedState.coverDir<0){
      const clamped=Math.max(0,Math.min(innerWidth,dx));
      pagedState.coverEl.style.transform=`translate3d(${clamped-innerWidth}px,0,0)`;
    }
  } else {
    // Edge resistance at chapter start/end
    const edge=(pagedState.page===0&&dx>0)||(pagedState.page===pagedState.total-1&&dx<0);
    applyMdTransform(pagedState.page,edge?dx*0.28:dx,false);
  }
},{passive:true});
document.addEventListener('touchend',()=>{
  if(!pDrag)return;
  const d=pDrag;pDrag=null;
  if(!d.locked)return;
  const dt=Math.max(1,Date.now()-d.t0);
  const vel=Math.abs(d.dx)/dt;
  const commit=Math.abs(d.dx)>innerWidth*0.18||vel>0.35;
  const dir=d.dx<0?1:-1;
  const target=pagedState.page+dir;
  if(commit&&(target<0||target>=pagedState.total)){
    clearCoverLayer();
    applyMdTransform(pagedState.page,0,pagedState.mode!=='none');
    jumpAdjacentChapter(dir);
    return;
  }
  if(pagedState.mode==='none'){
    if(commit){pagedState.page=target;applyMdTransform(target,0,false);updatePagedFooter();}
    return;
  }
  if(pagedState.mode==='cover'&&pagedState.coverEl){
    pagedState.animating=true;
    const layer=pagedState.coverEl;
    layer.classList.add('is-animating');
    if(pagedState.coverDir>0){
      if(commit){
        layer.style.transform='translate3d(-105%,0,0)';
        pagedState.page=target;updatePagedFooter();
        pagedState.timer=setTimeout(clearCoverLayer,260);
      } else {
        layer.style.transform='translate3d(0,0,0)';
        pagedState.timer=setTimeout(()=>{applyMdTransform(pagedState.page,0,false);clearCoverLayer();},260);
      }
    } else if(pagedState.coverDir<0){
      if(commit){
        layer.style.transform='translate3d(0,0,0)';
        pagedState.page=target;updatePagedFooter();
        pagedState.timer=setTimeout(()=>{applyMdTransform(target,0,false);clearCoverLayer();},260);
      } else {
        layer.style.transform='translate3d(-105%,0,0)';
        pagedState.timer=setTimeout(clearCoverLayer,260);
      }
    }
    return;
  }
  pagedState.animating=true;
  if(commit)pagedState.page=target;
  applyMdTransform(pagedState.page,0,true);
  updatePagedFooter();
  pagedState.timer=setTimeout(()=>{pagedState.animating=false;q('#content.reading .markdown')?.classList.remove('is-animating');},250);
},{passive:true});
/* 手机沉浸阅读态：记录按下坐标，支持三分热区翻页（左/中/右）与菜单唤出 */
let tapStart=null;
document.addEventListener('pointerdown',event=>{
  lastActiveAt=Date.now();
  if(!document.documentElement.classList.contains('reader-immersive'))return;
  tapStart={x:event.clientX,y:event.clientY,t:Date.now(),sy:scrollY};
},{passive:true});
document.addEventListener('click',event=>{
  if(event.target.closest?.('#m-sheet-backdrop')){closeMobileSheets();return;}
  const target=event.target.closest('button,a');
  if(!target){
    if(document.documentElement.classList.contains('reader-immersive')&&tapStart){
      const dx=Math.abs(event.clientX-tapStart.x),dy=Math.abs(event.clientY-tapStart.y);
      const scrolled=Math.abs(scrollY-tapStart.sy);
      const sel=window.getSelection?.()?.toString().trim();
      if(!sel&&dx<12&&dy<12&&scrolled<8&&!event.target.closest('.reader-chrome,#studio-drawer,.m-sheet')){
        if(q('#m-type-sheet:not([hidden])')||q('#m-toc-sheet:not([hidden])')){closeMobileSheets();return;}
        if(document.documentElement.classList.contains('reader-chrome-open')){
          document.documentElement.classList.remove('reader-chrome-open');
          return;
        }
        if(pagedState.active){
          if(event.clientX<innerWidth*0.3){stepPage(-1);return;}
          if(event.clientX>innerWidth*0.7){stepPage(1);return;}
          document.documentElement.classList.add('reader-chrome-open');
          return;
        }
        if(event.clientY>=innerHeight*0.22&&event.clientY<=innerHeight*0.78){
          document.documentElement.classList.add('reader-chrome-open');
        }
      }
      tapStart=null;
    }
    return;
  }
  tapStart=null;
  lastActiveAt=Date.now();
  if(target.tagName==='A')landedViaClick=true;
  const bookRow=target.closest('.book-row');
  if(bookRow&&isMobileReader()&&bookRow.dataset.projectId){
    event.preventDefault();
    const pid=bookRow.dataset.projectId;
    const savedCh=readPreference('chapter:'+pid,null);
    const p=snapshot.projects.find(x=>x.id===pid);
    const ch=savedCh&&p?.chapters.find(c=>c.id===savedCh&&c.exists);
    landedViaClick=true;
    if(ch){
      location.hash=href(pid,'read',ch.id);
    } else {
      try{sessionStorage.setItem('studio:openOverview',pid);}catch{}
      location.hash=href(pid,'progress');
    }
    return;
  }
  if(target.closest('.m-toc-row')){closeMobileSheets();document.documentElement.classList.remove('reader-chrome-open');}
  if(target.closest('.m-bm-link')){pendingScrollRatio=Number(target.dataset.bmRatio??0);closeMobileSheets();document.documentElement.classList.remove('reader-chrome-open');}
  if(target.dataset.mBmEdit){editingBmId=target.dataset.mBmEdit;renderMobileToc();requestAnimationFrame(()=>q('#m-bm-edit-ta')?.focus());return;}
  if(target.dataset.mBmCancel){editingBmId='';renderMobileToc();return;}
  if(target.dataset.mBmSave){const ta=q('#m-bm-edit-ta');saveBmNote(target.dataset.mBmSave,ta?.value||'').then(ok=>{if(ok){editingBmId='';renderMobileToc();}});return;}
  if(target.dataset.mBmDel){
    const r=route();
    if(r){
      api(`/api/studio/projects/${r.id}/bookmarks`,{method:'POST',headers:{'Content-Type':'application/json','X-Workbench-Token':snapshot.sessionToken},body:JSON.stringify({action:'remove',id:target.dataset.mBmDel})})
        .then(data=>{bookmarksCache.set(r.id,Array.isArray(data?.bookmarks)?data.bookmarks:[]);syncBookmarkUi();renderMobileToc();})
        .catch(err=>alert(err.message||'删除失败'));
    }
    return;
  }
  if(target.dataset.mTocTab){mTocState.tab=target.dataset.mTocTab;renderMobileToc();return;}
  if(target.dataset.mJump){closeMobileSheets();document.documentElement.classList.remove('reader-chrome-open');const r=route();if(r)location.hash=href(r.id,'read',target.dataset.mJump);return;}
  if(target.dataset.mTheme){const key=target.dataset.mTheme;if(key!=='dark')writePreference('lastLightTheme',key);writePreference('appearance',key);applyAppearance();return;}
  if(target.dataset.mSize){const next=stepValue('fontSize',Number(target.dataset.mSize));applyTypography();syncMobileThemeState();const el=q('#m-font-val');if(el)el.textContent=String(next);if(pagedState.active)measurePagedLayout(getCurrentReadRatio());return;}
  if(target.dataset.mLeading){writePreference('lineHeight',Number(target.dataset.mLeading));applyTypography();syncMobileThemeState();if(pagedState.active)measurePagedLayout(getCurrentReadRatio());return;}
  if(target.dataset.mPagemode){const ratio=getCurrentReadRatio();writePreference('pageMode',target.dataset.mPagemode);syncMobileThemeState();syncPagedMode(route()?.view==='read',ratio);return;}
  if(target.dataset.mTocPage!==undefined){mTocState.page=Number(target.dataset.mTocPage);renderMobileToc();q('#m-toc-body')?.scrollTo(0,0);return;}
  if(target.dataset.mAct){
    const act=target.dataset.mAct;
    if(act==='close-sheets'){closeMobileSheets();return;}
    if(act==='toggle-bm'){toggleBookmark();return;}
    if(act==='bm-quick-note'){
      hideBmToast();
      const bar=q('#m-bm-note-bar'),inp=q('#m-bm-note-input');
      if(bar&&inp){inp.value='';bar.removeAttribute('hidden');requestAnimationFrame(()=>inp.focus());}
      return;
    }
    if(act==='bm-close-quick-note'){closeQuickNote();return;}
    if(act==='bm-save-quick-note'){
      const inp=q('#m-bm-note-input');
      saveBmNote(lastBmId,inp?.value||'').then(ok=>{if(ok)closeQuickNote();});
      return;
    }
    if(act==='toggle-night'){toggleAppearance();return;}
    if(act==='open-type'){hideBmToast();closeQuickNote();closeMobileSheets();syncMobileThemeState();q('#m-type-sheet')?.removeAttribute('hidden');q('#m-sheet-backdrop')?.removeAttribute('hidden');document.documentElement.classList.add('m-sheet-open');return;}
    if(act==='open-toc'){
      hideBmToast();closeQuickNote();closeMobileSheets();
      const r=route(),project=snapshot.projects.find(p=>p.id===r?.id);
      if(project){
        const avail=project.chapters.filter(c=>c.exists);
        const list=mTocState.order==='desc'?[...avail].reverse():avail;
        const idx=list.findIndex(c=>c.id===current?.chapterId);
        mTocState.page=idx>=0?Math.floor(idx/50)+1:1;
      }
      renderMobileToc();q('#m-toc-sheet')?.removeAttribute('hidden');q('#m-sheet-backdrop')?.removeAttribute('hidden');
      document.documentElement.classList.add('m-sheet-open');
      requestAnimationFrame(()=>q('.m-toc-row.current')?.scrollIntoView({block:'center'}));
      return;
    }
    if(act==='toc-order'){mTocState.order=mTocState.order==='desc'?'asc':'desc';mTocState.page=1;renderMobileToc();return;}
    if(act==='toc-locate'){
      const r=route(),project=snapshot.projects.find(p=>p.id===r?.id);
      if(project){
        const avail=project.chapters.filter(c=>c.exists);
        const list=mTocState.order==='desc'?[...avail].reverse():avail;
        const idx=list.findIndex(c=>c.id===current?.chapterId);
        mTocState.page=idx>=0?Math.floor(idx/50)+1:1;
        renderMobileToc();
        requestAnimationFrame(()=>q('.m-toc-row.current')?.scrollIntoView({block:'center'}));
      }
      return;
    }
  }
  if(target.dataset.progressOrder){const r=route(),project=snapshot.projects.find(p=>p.id===r?.id);if(project){progressOrders.set(r.id,target.dataset.progressOrder);progressPages.set(r.id,1);q('#content').innerHTML=progressPage(project);}return;}
  if(target.dataset.progressLocate!==undefined){const r=route(),project=snapshot.projects.find(p=>p.id===r?.id);if(project){locateProgressPage(project);q('#content').innerHTML=progressPage(project);requestAnimationFrame(()=>q('.ch-read')?.scrollIntoView({block:'center'}));}return;}
  if(target.dataset.shelfPage){shelfPage=Number(target.dataset.shelfPage);q('#content').innerHTML=shelf(snapshot.projects,snapshot.warnings,shelfPage,lastReading());q('.library')?.scrollIntoView({block:'start'});return;}
  if(target.dataset.progressPage!==undefined){const r=route(),project=snapshot.projects.find(p=>p.id===r?.id);if(project){progressPages.set(r.id,Number(target.dataset.progressPage));q('#content').innerHTML=progressPage(project);}return;}
  if(target.dataset.statusFilter){const r=route(),project=snapshot.projects.find(p=>p.id===r?.id);if(project){progressFilters.set(project.id,target.dataset.statusFilter);progressPages.delete(project.id);q('#content').innerHTML=progressPage(project);}return;}
  if(target.id==='workspace-label'||target.dataset.openWorkspace!==undefined){q('#workspace-path').value=snapshot.workspace||'';q('#workspace-error').textContent='';q('#workspace-dialog').showModal();return;}
  if(target.id==='workspace-browse'){
    /* 弹系统目录选择框：由本地服务端代弹（浏览器不向网页暴露绝对路径），选中即回填输入框，取消不动 */
    const button=target;button.disabled=true;button.textContent='选择中…';
    (async()=>{
      try{
        const data=await api('/api/pick-folder',{method:'POST',headers:{'Content-Type':'application/json','X-Workbench-Token':snapshot.sessionToken},body:JSON.stringify({from:snapshot.workspace})});
        if(data.path){q('#workspace-path').value=data.path;q('#workspace-error').textContent='';q('#workspace-path').focus();}
      }catch(error){q('#workspace-error').textContent=error.message||'无法弹出系统选择框，请手动填写路径';}
      finally{button.disabled=false;button.textContent='浏览…';}
    })();
    return;
  }
  if(target.id==='appearance-toggle'){toggleAppearance();return;}
  /* —— 设置窗口 —— */
  if(target.id==='open-settings'){openSettings();return;}
  if(target.dataset.settingsTab){settings.tab=target.dataset.settingsTab;renderSettings();return;}
  if(target.dataset.prefKey){togglePrefChip(target);return;}
  if(target.dataset.prefAdd!==undefined){beginPrefAdd(target);return;}
  const countWrap=target.closest('[data-count-key]');
  if(countWrap&&target.dataset.countStep){
    if(settings.draft){
      const next=Math.min(500,Math.max(1,(settings.draft.typicalChapterCount??20)+Number(target.dataset.countStep)));
      settings.draft.typicalChapterCount=next;
      countWrap.querySelector('b').textContent=String(next);
      prefsStatus('有未保存的改动');
    }
    return;
  }
  const uiStepWrap=target.closest('[data-ui-step]');
  if(uiStepWrap&&target.dataset.countStep){
    const key=uiStepWrap.dataset.uiStep;
    const next=stepValue(key,Number(target.dataset.countStep));
    applyUiTypography();
    uiStepWrap.querySelector('b').textContent=key==='uiLineHeight'?next.toFixed(1):String(next);
    return;
  }
  if(target.dataset.uiFont){writePreference('uiFont',target.dataset.uiFont);applyUiFont();return;}
  if(target.dataset.appearanceChoice){writePreference('appearance',target.dataset.appearanceChoice);applyAppearance();return;}
  if(target.dataset.indentToggle!==undefined){
    const next=readPreference('readerIndent',true)===false;
    writePreference('readerIndent',next);applyReaderIndent();
    target.setAttribute('aria-pressed',String(next));
    return;
  }
  if(target.dataset.resetPrefs!==undefined){
    if(confirm('清空排版偏好与各书阅读位置？\n（保留最近打开的工作区与上次阅读的书）')){
      clearPreferences();
      applyTypography();applyReaderFont();applyUiFont();applyUiTypography();applyReaderIndent();applyAppearance();applySidebarCollapsed();
      renderSettings();
    }
    return;
  }
  if(target.dataset.prefsSave!==undefined){savePrefs();return;}
  if(target.dataset.prefsRevert!==undefined){settings.draft=clientPreferences(snapshot.preferences?.preferences??null);renderSettings();return;}
  if(target.dataset.closeDialog){document.getElementById(target.dataset.closeDialog)?.close();return;}
  if(target.dataset.recentWorkspace){q('#workspace-path').value=target.dataset.recentWorkspace;q('#workspace-form').requestSubmit();return;}
  if(target.dataset.readerFont){writePreference('readerFont',target.dataset.readerFont);applyReaderFont();if(pagedState.active)requestAnimationFrame(()=>measurePagedLayout(getCurrentReadRatio()));return;}
  if(target.dataset.headingLink){event.preventDefault();landedViaClick=false;/* 原地滚动，未发生导航，不消费「点击进入即回顶」标记 */let id=target.getAttribute('href').slice(1);try{id=decodeURIComponent(id);}catch{}document.getElementById(id)?.scrollIntoView({block:'start'});return;}
  if(target.dataset.unavailableLink){event.preventDefault();return;}
  if(target.id==='settings-toggle'){const panel=q('#reading-settings');const show=panel.hidden;panel.hidden=!show;target.setAttribute('aria-expanded',String(show));return;}
  if(target.id==='retry-document'||target.id==='reload-document'){saveScroll();display({reload:true});}
  if(target.id==='retry-connection'){connect();refresh().catch(()=>{});}
});
document.addEventListener('click',event=>{
  const origin=event.target instanceof Element?event.target:null;
  if(origin?.closest('#reading-settings,#settings-toggle'))return;
  closeReadingSettings();
});
q('#workspace-form').addEventListener('submit',async event=>{
  event.preventDefault();if(switchingWorkspace)return;
  switchingWorkspace=true;catalogEpoch++;q('#workspace-form button[type="submit"]').disabled=true;q('#workspace-error').textContent='正在打开…';
  try{
    await api('/api/workspaces/open',{method:'POST',headers:{'Content-Type':'application/json','X-Workbench-Token':snapshot.sessionToken},body:JSON.stringify({path:q('#workspace-path').value.trim()})});
    saveScroll();controller?.abort();requestNumber++;current=null;progressFilters.clear();lastChanges={projects:new Set(),docs:new Map()};history.replaceState(null,'','#/');
    snapshot=await api('/api/projects');configurePreferenceScope(snapshot.workspace);workspaceInfo();q('#workspace-dialog').close();await display();
  }catch(error){q('#workspace-error').textContent=error.message;}
  finally{switchingWorkspace=false;q('#workspace-form button[type="submit"]').disabled=false;refresh().catch(()=>{});}
});
document.addEventListener('input',event=>{
  const target=event.target;
  if(target.dataset.typeSlider){writePreference(target.dataset.typeSlider,Number(target.value));target.nextElementSibling.textContent=target.value;applyTypography();syncMobileThemeState();return;}
  if(target.id==='m-ch-slider'){
    const r=route(),project=snapshot.projects.find(p=>p.id===r?.id),preview=q('#m-ch-preview');
    if(!project||!preview)return;
    const avail=project.chapters.filter(c=>c.exists);
    const ch=avail[Number(target.value)];
    if(ch){preview.textContent=`第 ${ch.number??'?'} 章 · ${ch.title}`;preview.hidden=false;}
  }
});
document.addEventListener('change',event=>{
  const target=event.target;
  if(target.id==='m-ch-slider'){
    const r=route(),project=snapshot.projects.find(p=>p.id===r?.id),preview=q('#m-ch-preview');
    if(preview)preview.hidden=true;
    if(!project)return;
    const avail=project.chapters.filter(c=>c.exists);
    const ch=avail[Number(target.value)];
    if(ch&&ch.id!==current?.chapterId){landedViaClick=true;document.documentElement.classList.remove('reader-chrome-open');location.hash=href(r.id,'read',ch.id);}
  }
});
document.addEventListener('focusout',event=>{
  if(event.target instanceof Element&&event.target.dataset.prefInput!==undefined)commitPrefAdd(event.target,true);
});
document.addEventListener('keydown',event=>{
  lastActiveAt=Date.now();
  if(event.target?.id==='m-bm-note-input'){
    if(event.key==='Enter'){event.preventDefault();saveBmNote(lastBmId,event.target.value||'').then(ok=>{if(ok)closeQuickNote();});}
    else if(event.key==='Escape'){event.preventDefault();closeQuickNote();}
    return;
  }
  const chipInput=event.target instanceof Element?event.target.closest('[data-pref-input]'):null;
  if(chipInput){
    if(event.key==='Enter'){event.preventDefault();commitPrefAdd(chipInput,true);}
    else if(event.key==='Escape'){event.preventDefault();commitPrefAdd(chipInput,false);}
    return;
  }
  if(event.key==='Escape'){closeDrawer(true);closeReadingSettings(true);return;}
  if(document.querySelector('dialog[open]'))return;
  if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey)return;
  const tag=event.target.tagName;
  if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||event.target.isContentEditable)return;
  const r=route();
  if(!r)return;
  const project=snapshot.projects.find(p=>p.id===r.id);
  if(!project)return;
  if(r.view==='read'&&(event.key==='ArrowLeft'||event.key==='ArrowRight')){
    const available=project.chapters.filter(c=>c.exists);
    const index=available.findIndex(c=>c.id===current?.chapterId);
    if(index<0)return;
    const target=event.key==='ArrowLeft'?available[index-1]:available[index+1];
    if(target){event.preventDefault();landedViaClick=true;location.hash=href(r.id,'read',target.id);}
  } else if(/^[1-5]$/.test(event.key)){
    const key=tabViews[Number(event.key)-1];
    if(key&&key!==r.view){event.preventDefault();location.hash=href(r.id,key);}
  }
});
let scrollTimer,lastAutoHideY=0;
addEventListener('scroll',()=>{
  lastActiveAt=Date.now();
  updateScrollLine();
  const tip=q('#report-tip');if(tip&&!tip.hidden)tip.hidden=true;
  if(document.documentElement.classList.contains('reader-chrome-open')&&!q('#m-type-sheet:not([hidden])')&&!q('#m-toc-sheet:not([hidden])')&&Math.abs(scrollY-lastAutoHideY)>40){
    document.documentElement.classList.remove('reader-chrome-open');
  }
  if(!document.documentElement.classList.contains('reader-chrome-open'))lastAutoHideY=scrollY;
  clearTimeout(scrollTimer);scrollTimer=setTimeout(saveScroll,150);
},{passive:true});
/* 审读图表悬停层：所有 [data-tip] 共用一个浮动提示；离开提示元素时才隐藏 */
document.addEventListener('mouseover',event=>{
  const tip=event.target instanceof Element?event.target.closest('[data-tip]'):null;
  const panel=q('#report-tip');
  if(!panel||!tip)return;
  panel.textContent=tip.dataset.tip;
  panel.hidden=false;
  const box=tip.getBoundingClientRect(),self=panel.getBoundingClientRect();
  const left=Math.min(innerWidth-self.width-8,Math.max(8,box.left+box.width/2-self.width/2));
  let top=box.top-self.height-8;
  if(top<8)top=Math.min(innerHeight-self.height-8,box.bottom+8);
  panel.style.left=left+'px';panel.style.top=top+'px';
});
document.addEventListener('mouseout',event=>{
  const from=event.target instanceof Element?event.target.closest('[data-tip]'):null;
  const to=event.relatedTarget instanceof Element?event.relatedTarget?.closest('[data-tip]'):null;
  if(from&&(!to||from!==to))q('#report-tip')?.setAttribute('hidden','');
});
addEventListener('hashchange',()=>{clearTimeout(scrollTimer);if(current?.key)writePreference('position:'+current.key,scrollY);closeDrawer();display();});
addEventListener('pagehide',()=>{saveScroll();events?.close();});
setInterval(()=>{
  if(route()?.view!=='read'||document.visibilityState!=='visible'||Date.now()-lastActiveAt>60000)return;
  try{
    const sk=`novel-workbench:readStats:${todayKey()}`;
    const st=JSON.parse(localStorage.getItem(sk)||'{"seconds":0,"chapters":[]}');
    localStorage.setItem(sk,JSON.stringify({seconds:(Number(st.seconds)||0)+5,chapters:Array.isArray(st.chapters)?st.chapters:[]}));
  }catch{}
},5000);
history.scrollRestoration='manual';
applyTypography();applyReaderFont();applyUiFont();applyUiTypography();applyReaderIndent();applyAppearance();applySidebarCollapsed();
try {snapshot=await api('/api/projects');configurePreferenceScope(snapshot.workspace);workspaceInfo();q('#restart-command').textContent=snapshot.restartCommand||'请重新运行启动书房时的 node 命令。';await display();connect();}
catch(error){q('#content').innerHTML=empty('无法读取工作区',error.message);q('#connection-help').hidden=false;connect();}
