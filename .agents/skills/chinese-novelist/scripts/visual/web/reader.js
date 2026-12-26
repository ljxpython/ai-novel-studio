import { escapeHtml as e } from './markdown.js';
import { href, inkbar } from './views.js';

const memory=new Map();
let preferenceScope='';
/* 排版偏好的单一事实源：默认值/范围/选项。settings.js（控件范围）、app.js（步进与 uiState）都从这张表取数；
   boot.js 因必须在首帧前以经典脚本执行无法 import，保留一份等值内联并以此表为准（改值两处同步）。 */
export const TYPOGRAPHY={
  readerFont:{values:['kai','song','hei'],default:'kai'},
  uiFont:{values:['kai','song','hei','system'],default:'kai'},
  appearance:{values:['light','dark','paper','ivory','wheat','sage']},
  pageMode:{values:['scroll','none','slide','cover'],default:'scroll'},
  readerIndent:{default:true},
  fontSize:{min:15,max:26,default:18},
  lineHeight:{min:1.6,max:2.6,default:2.1,step:0.1},
  uiFontSize:{min:13,max:17,default:14},
  uiLineHeight:{min:1.5,max:2,default:1.7,step:0.1},
};
export function configurePreferenceScope(workspace){preferenceScope=workspace||'';}
const scopedKey=key=>/^(position|chapter):/.test(key)?preferenceScope+':'+key:key;
export function readPreference(key,fallback) {
  key=scopedKey(key);
  try { const value=localStorage.getItem('novel-workbench:'+key);return value===null?fallback:JSON.parse(value); }
  catch { return memory.has(key)?memory.get(key):fallback; }
}
export function writePreference(key,value) { key=scopedKey(key);memory.set(key,value);try{localStorage.setItem('novel-workbench:'+key,JSON.stringify(value));}catch{} }
/* 重置偏好：清掉本前缀下所有键（含各工作区阅读位置），只保留最近工作区与上次阅读的书 */
export function clearPreferences(){
  const keep=new Set(['recentWorkspaces','lastRead']);
  let removed=0;
  try{
    const prefix='novel-workbench:';
    for(let i=localStorage.length-1;i>=0;i--){
      const key=localStorage.key(i);
      if(!key||!key.startsWith(prefix))continue;
      const short=key.slice(prefix.length);
      const unscoped=preferenceScope&&short.startsWith(preferenceScope+':')?short.slice(preferenceScope.length+1):short;
      if(keep.has(short)||keep.has(unscoped))continue;
      localStorage.removeItem(key);memory.delete(key);removed++;
    }
  }catch{}
  return removed;
}
const clamp=(rule,value)=>Math.min(rule.max,Math.max(rule.min,Number(value)||rule.default));
export function applyTypography() {
  document.documentElement.style.setProperty('--reader-size',`${clamp(TYPOGRAPHY.fontSize,readPreference('fontSize',TYPOGRAPHY.fontSize.default))}px`);
  document.documentElement.style.setProperty('--reader-leading',String(clamp(TYPOGRAPHY.lineHeight,readPreference('lineHeight',TYPOGRAPHY.lineHeight.default))));
}
/* 字体两键（readerFont/uiFont）同一套逻辑：根元素 data-* 切 CSS 作用域，选项按钮同步 aria */
const applyFont=key=>{
  const rule=TYPOGRAPHY[key],font=readPreference(key,rule.default),attr=key.replace(/[A-Z]/g,m=>'-'+m.toLowerCase());
  document.documentElement.dataset[key]=rule.values.includes(font)?font:rule.default;
  document.querySelectorAll(`[data-${attr}]`).forEach(el=>{if(el.tagName==='BUTTON')el.setAttribute('aria-pressed',String(el.dataset[key]===font));});
};
export function applyReaderFont(){applyFont('readerFont');}
export function applyUiTypography(){
  document.documentElement.style.setProperty('--ui-size',`${clamp(TYPOGRAPHY.uiFontSize,readPreference('uiFontSize',TYPOGRAPHY.uiFontSize.default))}px`);
  document.documentElement.style.setProperty('--ui-leading',String(clamp(TYPOGRAPHY.uiLineHeight,readPreference('uiLineHeight',TYPOGRAPHY.uiLineHeight.default))));
}
export function applyUiFont(){applyFont('uiFont');}
export function applyReaderIndent(){
  document.documentElement.dataset.readerIndent=readPreference('readerIndent',TYPOGRAPHY.readerIndent.default)===false?'false':'true';
}

/* 阅读器工具栏（只留排版）+ 定位轨 + 排版弹层 + 章尾翻章 + 手机沉浸态壳 */
export function controls(project,chapter,isReading=false) {
  const available=project.chapters.filter(c=>c.exists);
  const index=chapter?available.findIndex(c=>c.id===chapter.id):-1;
  const prev=index>0?available[index-1]:null,next=index>=0&&index<available.length-1?available[index+1]:null;
  const fontSize=Number(readPreference('fontSize',TYPOGRAPHY.fontSize.default)),lineHeight=Number(readPreference('lineHeight',TYPOGRAPHY.lineHeight.default));
  const fonts=[['kai','楷体'],['song','宋体'],['hei','黑体']].map(([key,label])=>`<button type="button" data-reader-font="${key}" aria-pressed="false">${label}</button>`).join('');
  const typography=`<div id="reading-settings" class="popover" hidden><div class="field"><span class="field-label" id="reader-font-label">字体</span><span class="segmented small" role="group" aria-labelledby="reader-font-label">${fonts}</span></div><label class="field">字号<input data-type-slider="fontSize" type="range" min="${TYPOGRAPHY.fontSize.min}" max="${TYPOGRAPHY.fontSize.max}" value="${fontSize}"><output>${fontSize}</output></label><label class="field">行距<input data-type-slider="lineHeight" type="range" min="${TYPOGRAPHY.lineHeight.min}" max="${TYPOGRAPHY.lineHeight.max}" step="${TYPOGRAPHY.lineHeight.step}" value="${lineHeight}"><output>${lineHeight}</output></label></div>`;
  const chLabel=chapter?`第 ${chapter.number??'?'} 章 · ${e(chapter.title)}`:e(project.title);
  const chEstMin=chapter?.actualWordCount?Math.max(1,Math.round(Number(chapter.actualWordCount)/400)):0;
  const themes=[
    ['paper','宣纸','#f2ecdd'],
    ['ivory','象牙','#faf9f6'],
    ['wheat','麦黄','#e9dec3'],
    ['sage','青黛','#dce6d8'],
    ['dark','暗夜','#1e1d1a'],
  ].map(([key,label,swatch])=>`<button type="button" class="m-theme-dot" data-m-theme="${key}" aria-label="${label}" title="${label}" aria-pressed="false"><i style="background:${swatch}"></i><span>${label}</span></button>`).join('');
  const leadings=[['1.8','紧凑'],['2.1','舒适'],['2.4','宽松']].map(([val,label])=>`<button type="button" data-m-leading="${val}" aria-pressed="${Math.abs(lineHeight-Number(val))<0.08}">${label}</button>`).join('');
  const curPageMode=readPreference('pageMode','scroll');
  const pageModes=[['scroll','上下'],['none','直切'],['slide','平推'],['cover','覆盖']].map(([val,label])=>`<button type="button" data-m-pagemode="${val}" aria-pressed="${curPageMode===val}">${label}</button>`).join('');
  const mobileChrome=isReading&&chapter?`
    <div class="m-reader-peek-top" aria-hidden="true"><span class="m-peek-title">${chLabel}</span></div>
    <div class="m-reader-peek-bot" aria-hidden="true"><span>${index+1} / ${available.length}</span><span id="m-scroll-pct">0.0%</span></div>
    <div class="m-reader-top reader-chrome" role="toolbar" aria-label="阅读快捷栏">
      <a class="m-top-back" href="${href(project.id,'progress')}" aria-label="返回目录">‹ 返回</a>
      <span class="m-top-actions">
        <button type="button" class="m-top-btn" data-studio-act="lock">锁定</button>
        <button type="button" class="m-top-btn" data-studio-act="toggle-drawer">检查</button>
        <button type="button" class="m-top-btn" data-studio-act="export">导出</button>
      </span>
    </div>
    <div class="m-reader-bot reader-chrome" role="toolbar" aria-label="阅读控制栏">
      <div id="m-ch-preview" class="m-ch-preview" hidden></div>
      <div id="m-ch-eta" class="m-ch-eta">${chEstMin?`本章约 ${chEstMin} 分钟`:''}</div>
      <div class="m-slider-row">
        <button type="button" class="m-step-btn" data-m-jump="${prev?e(prev.id):''}" ${prev?'':'disabled'}>上一章</button>
        <input id="m-ch-slider" type="range" min="0" max="${Math.max(0,available.length-1)}" step="1" value="${Math.max(0,index)}" aria-label="跳转章节">
        <button type="button" class="m-step-btn" data-m-jump="${next?e(next.id):''}" ${next?'':'disabled'}>下一章</button>
      </div>
      <div class="m-tools-row">
        <button type="button" class="m-tool-btn" data-m-act="open-toc"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 5.5h12M4 10h12M4 14.5h8"/></svg><span>目录</span></button>
        <button type="button" class="m-tool-btn" id="m-bm-btn" data-m-act="toggle-bm" aria-pressed="false"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M5.5 3.5h9a1 1 0 0 1 1 1v12l-5.5-3.6L4.5 16.5v-12a1 1 0 0 1 1-1z"/></svg><span id="m-bm-label">书签</span></button>
        <button type="button" class="m-tool-btn" data-m-act="toggle-night"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M15.8 11.7A6.8 6.8 0 0 1 8.3 4.2a6.8 6.8 0 1 0 7.5 7.5z"/></svg><span id="m-night-label">夜间</span></button>
        <button type="button" class="m-tool-btn" data-m-act="open-type"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 15.5 8.2 4.5h1l4.2 11M5.6 11.5h6.2M14.5 10.5h3M16 9v3"/></svg><span>排版</span></button>
      </div>
    </div>
    <div id="m-bm-toast" class="m-bm-toast reader-chrome" hidden role="status"><span>已存书签</span><button type="button" data-m-act="bm-quick-note">写备注</button></div>
    <div id="m-bm-note-bar" class="m-bm-note-bar reader-chrome" hidden>
      <input id="m-bm-note-input" type="text" maxlength="200" placeholder="写一句短备注（如：过渡略硬 / 金句可用）">
      <button type="button" class="m-bm-note-save" data-m-act="bm-save-quick-note">保存</button>
      <button type="button" class="ghost-btn" data-m-act="bm-close-quick-note">取消</button>
    </div>
    <div id="m-sheet-backdrop" class="m-sheet-backdrop reader-chrome" data-m-act="close-sheets" hidden></div>
    <section id="m-type-sheet" class="m-sheet reader-chrome" hidden aria-label="阅读排版设置">
      <div class="m-sheet-handle" aria-hidden="true"></div>
      <div class="m-sheet-head"><strong>阅读排版</strong><button type="button" class="ghost-btn" data-m-act="close-sheets">收起</button></div>
      <div class="m-sheet-row"><span class="m-sheet-label">字号</span><div class="m-font-stepper"><button type="button" data-m-size="-1">A−</button><b id="m-font-val">${fontSize}</b><button type="button" data-m-size="1">A+</button></div></div>
      <div class="m-sheet-row"><span class="m-sheet-label">行距</span><div class="m-seg">${leadings}</div></div>
      <div class="m-sheet-row"><span class="m-sheet-label">字体</span><div class="m-seg">${fonts}</div></div>
      <div class="m-sheet-row"><span class="m-sheet-label">底色</span><div class="m-themes">${themes}</div></div>
      <div class="m-sheet-row"><span class="m-sheet-label">翻页</span><div class="m-seg">${pageModes}</div></div>
    </section>
    <section id="m-toc-sheet" class="m-sheet m-toc-sheet reader-chrome" hidden aria-label="章节目录与书签">
      <div class="m-sheet-handle" aria-hidden="true"></div>
      <div class="m-toc-head"><span class="m-toc-tabs"><button type="button" class="m-toc-tab" data-m-toc-tab="chapters" aria-pressed="true">目录 · ${available.length}</button><button type="button" class="m-toc-tab" data-m-toc-tab="bookmarks" aria-pressed="false">书签<span id="m-bm-count"></span></button></span><span class="m-toc-head-acts"><button type="button" class="ghost-btn" data-m-act="toc-locate">当前章</button><button type="button" class="ghost-btn" data-m-act="toc-order">倒序</button><button type="button" class="ghost-btn" data-m-act="close-sheets">收起</button></span></div>
      <div id="m-toc-body" class="m-toc-body"></div>
      <div id="m-toc-pager" class="m-toc-pager"></div>
    </section>
  `:'';
  return {
    top:`<div class="reader-bar"><span class="reader-pos">${chapter?`第 ${chapter.number??'?'} 章 · ${e(chapter.title)} · ${index+1} / ${available.length}${chEstMin?` · 约 ${chEstMin} 分钟`:''}`:e(project.title)}</span><span class="grow"></span><button type="button" id="settings-toggle" class="ghost-btn" aria-expanded="false" aria-controls="reading-settings">排版</button>${typography}</div><div class="scroll-line" aria-hidden="true"><span id="scroll-line-fill"></span></div>${isReading&&project.chapters.length?inkbar(project,{interactive:true,rail:true,currentId:chapter?.id}):''}${mobileChrome}`,
    bottom:chapter?`<div class="chapter-paging">${prev?`<a class="page-link" href="${href(project.id,'read',prev.id)}"><small>上一章</small><span>第${prev.number??'?'}章 ${e(prev.title)}</span></a>`:`<span class="page-link none"><small>上一章</small><span>已是首章</span></span>`}<span class="page-count">${index+1} / ${available.length}${chEstMin?`<small class="page-eta">约 ${chEstMin} 分钟</small>`:''}</span>${next?`<a class="page-link forward" href="${href(project.id,'read',next.id)}"><small>下一章</small><span>第${next.number??'?'}章 ${e(next.title)}</span></a>`:`<span class="page-link none forward"><small>下一章</small><span>已是末章</span></span>`}</div>`:'',
  };
}

export function enhanceDocument(container) {
  for(const table of container.querySelectorAll('table')) {const wrap=document.createElement('div');wrap.className='table-scroll';table.replaceWith(wrap);wrap.append(table);}
  return [...container.querySelectorAll('h1[id],h2[id],h3[id]')];
}
