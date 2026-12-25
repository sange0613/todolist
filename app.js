'use strict';
const LEGACY_KEY = 'liubai-board-v1';
const KEY = 'liubai-workspace-v2';
const IMPORT_BACKUP_KEY='liubai-before-import';
const defaults = [{id:'todo',label:'待办'},{id:'doing',label:'进行中'},{id:'done',label:'已完成'}];
const $ = id => document.getElementById(id);
const localDate = () => {const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const samples = () => [
{id:uid(),title:'写下第一件要做的事',notes:'点击卡片，换成你自己的内容。',status:'todo',due:'',sample:true},
{id:uid(),title:'一次只专注一件事',notes:'拖动卡片，或使用卡片底部的状态菜单。',status:'doing',due:'',sample:true},
{id:uid(),title:'给完成的事情留个位置',notes:'小小的进展，也值得被看见。',status:'done',due:'',sample:true}].map(t=>({...t,createdAt:new Date().toISOString(),tags:[]}));
function validTags(tags){return Array.isArray(tags)&&tags.length<=20&&tags.every(t=>typeof t==='string'&&t.trim()===t&&t.length>0&&t.length<=30)&&new Set(tags).size===tags.length;}
function validCreated(value){return value==null || (typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).getUTCFullYear()>=1900&&new Date(value).getUTCFullYear()<=9999);}
function validTask(t){return t && (t.project===undefined||(typeof t.project==='string'&&t.project===t.project.trim()&&t.project.length<=60)) && (t.tags===undefined||validTags(t.tags)) && validCreated(t.createdAt) && typeof t.id==='string' && t.id.length>0 && t.id.length<=150 && typeof t.title==='string' && t.title.trim().length>0 && t.title.length<=120 && typeof t.notes==='string' && t.notes.length<=5000 && typeof t.status==='string' && t.status.length>0 && t.status.length<=150 && typeof t.due==='string' && (!t.due || (/^\d{4}-\d{2}-\d{2}$/.test(t.due) && t.due>='1900-01-01' && t.due<='9999-12-31' && !Number.isNaN(Date.parse(t.due)) && new Date(t.due).toISOString().slice(0,10)===t.due));}
function validate(list){if(!Array.isArray(list)||list.length>10000||!list.every(validTask)||new Set(list.map(t=>t.id)).size!==list.length)throw Error('备份内容格式不正确');return list.map(t=>({id:t.id,title:t.title,notes:t.notes,status:t.status,due:t.due,sample:t.sample===true,createdAt:t.createdAt??null,tags:t.tags?[...t.tags]:[],project:t.project||''}));}
function validateWorkspace(raw){
 if(!raw || !Array.isArray(raw.boards)||!raw.boards.length||raw.boards.length>100)throw Error('看板备份格式不正确');
 const boards=raw.boards.map(b=>{if(!b||typeof b.id!=='string'||!b.id||b.id.length>150||typeof b.name!=='string'||!b.name.trim()||b.name.length>60||!Array.isArray(b.columns)||!b.columns.length||b.columns.length>30)throw Error('看板格式不正确');
 const cols=b.columns.map(c=>{if(!c||typeof c.id!=='string'||!c.id||c.id.length>150||typeof c.label!=='string'||!c.label.trim()||c.label.length>30)throw Error('分组格式不正确');if(c.completed!==undefined&&typeof c.completed!=='boolean')throw Error('完成列设置格式不正确');return {id:c.id,label:c.label,completed:c.completed??c.id==='done'};});
 if(new Set(cols.map(c=>c.id)).size!==cols.length)throw Error('分组重复');
 const list=validate(b.tasks);if(list.some(t=>!cols.some(c=>c.id===t.status)))throw Error('事项分组不存在');
 if(b.tagOptions!==undefined&&(!Array.isArray(b.tagOptions)||b.tagOptions.length>1000||!b.tagOptions.every(t=>typeof t==='string'&&t.trim()===t&&t.length>0&&t.length<=30)))throw Error('标签格式不正确');const tagOptions=[...new Set([...(b.tagOptions||[]),...list.flatMap(t=>t.tags)])];if(tagOptions.length>1000)throw Error('标签数量过多');if(b.projectOptions!==undefined&&(!Array.isArray(b.projectOptions)||b.projectOptions.length>1000||!b.projectOptions.every(v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=60)))throw Error('项目格式不正确');const projectOptions=[...new Set([...(b.projectOptions||[]),...list.map(t=>t.project).filter(Boolean)])];if(projectOptions.length>1000)throw Error('项目数量过多');return {id:b.id,name:b.name,columns:cols,tasks:list,tagOptions,projectOptions,projectLinks:validLinks(b.projectLinks)};});
 if(new Set(boards.map(b=>b.id)).size!==boards.length)throw Error('看板重复');
 const available=boards.filter(b=>!b.id.startsWith('recycle:'));if(!available.length)throw Error('缺少可用看板');return {boards,activeBoardId:available.some(b=>b.id===raw.activeBoardId)?raw.activeBoardId:available[0].id};
}
function initial(list){const id=uid();return {boards:[{id,name:'我的看板',columns:defaults.map(c=>({...c})),tagOptions:[],projectOptions:[],tasks:list}],activeBoardId:id};}
let workspace,storageAvailable=true,loadFailed=false;
let suiteHadData=false;
try{const raw=localStorage.getItem(KEY);const old=localStorage.getItem(LEGACY_KEY);suiteHadData=raw!==null||old!==null;workspace=raw!==null?validateWorkspace(JSON.parse(raw)):initial(old===null?samples():validate(JSON.parse(old)));}catch(e){workspace=initial([]);storageAvailable=false;loadFailed=true;}
let activeBoard=workspace.boards.find(b=>b.id===workspace.activeBoardId),tasks=activeBoard.tasks,columns=activeBoard.columns;
function useBoard(id){closeSearch();$('board-settings').open=false;workspace.activeBoardId=id;activeBoard=workspace.boards.find(b=>b.id===id);tasks=activeBoard.tasks;columns=activeBoard.columns;$('search').value='';$('project-filter').value='';$('tag-filter').value='';$('toast').hidden=true;undoAction=null;persist();}
function matchesTask(task,{query='',project='',tag=''}={}){
 const projectMatch=!project||(project.startsWith('kind:')&&task.project?.startsWith('【'+project.slice(5)+'】'))||(project==='none'?!task.project:project.startsWith('value:')&&task.project===project.slice(6));
 const tagMatch=!tag||(tag==='none'?!task.tags?.length:tag.startsWith('value:')&&task.tags?.includes(tag.slice(6)));
 const text=`${task.project||''} ${task.title} ${task.notes} ${(task.tags||[]).join(' ')}`.toLowerCase();
 return !!(projectMatch&&tagMatch&&(!query||text.includes(query.toLowerCase())));
}
let editing=null,dragged=null,undoAction=null,timer,draftTags=[],draftColumns=[],draftProject='';
function toast(message,undo){clearTimeout(timer);$('toast-text').textContent=message;undoAction=undo||null;$('undo').hidden=!undo;$('toast').hidden=false;timer=setTimeout(()=>{$('toast').hidden=true;undoAction=null;},12000);}
function persist(){try{activeBoard.tasks=tasks;localStorage.setItem(KEY,JSON.stringify(workspace));storageAvailable=true;$('saved').textContent='● 已保存在本机';window.dispatchEvent(new Event('liubai-workspace-change'));}catch(e){storageAvailable=false;$('saved').textContent='○ 尚未保存';toast('本机保存失败，请导出备份，避免丢失。');}render();}
function el(tag,cls,text){const n=document.createElement(tag);if(cls==='project-chip'&&text){let hue=0;for(const ch of text.replace(/^▱ /,''))hue=(hue*31+ch.codePointAt(0))%360;n.style.setProperty('--project-hue',String(hue));}if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function reorderItems(list,id,status,beforeId=null){
 const from=list.findIndex(t=>t.id===id);if(from<0||beforeId===id)return false;
 if(beforeId&&!list.some(t=>t.id===beforeId&&t.status===status))return false;
 const task=list[from],oldStatus=task.status;list.splice(from,1);task.status=status;
 let to=beforeId?list.findIndex(t=>t.id===beforeId):-1;
 if(to<0){for(let i=list.length-1;i>=0;i--)if(list[i].status===status){to=i+1;break;}if(to<0)to=list.length;}
 list.splice(to,0,task);const changed=from!==to||oldStatus!==status;if(changed)task.sample=false;return changed;
}
function move(id,status,beforeId=null){if(!columns.some(c=>c.id===status))return;if(reorderItems(tasks,id,status,beforeId))persist();}
let dragMarker=null,dragClientX=null,dragScrollTimer=null;
function clearDrag(){dragged=null;dragClientX=null;clearInterval(dragScrollTimer);dragScrollTimer=null;dragMarker?.remove();document.querySelectorAll('.drag-over,.dragging').forEach(n=>n.classList.remove('drag-over','dragging'));}
function dropBefore(cards,y){return [...cards.querySelectorAll('.card:not(.dragging)')].find(n=>{const r=n.getBoundingClientRect();return y<r.top+r.height/2;})||null;}
function showDropPosition(section,cards,e){e.preventDefault();e.dataTransfer.dropEffect='move';dragClientX=e.clientX;document.querySelectorAll('.drag-over').forEach(n=>n.classList.remove('drag-over'));section.classList.add('drag-over');const before=dropBefore(cards,e.clientY);if(!dragMarker){dragMarker=el('div','drop-marker');dragMarker.setAttribute('aria-hidden','true');}const r=cards.getBoundingClientRect();const last=[...cards.querySelectorAll('.card:not(.dragging)')].at(-1);const y=before?before.getBoundingClientRect().top-5:last?last.getBoundingClientRect().bottom+4:r.top;dragMarker.style.left=r.left+'px';dragMarker.style.top=y+'px';dragMarker.style.width=r.width+'px';if(!dragMarker.isConnected)document.body.append(dragMarker);}
function startDragScroll(){clearInterval(dragScrollTimer);dragScrollTimer=setInterval(()=>{if(!dragged||dragClientX===null)return;const board=$('board'),r=board.getBoundingClientRect();if(dragClientX<r.left+42)board.scrollLeft-=17;else if(dragClientX>r.right-42)board.scrollLeft+=17;},40);}
function updatePositionControls(){const task=tasks.find(t=>t.id===editing);$('position-controls').hidden=!task;if(!task)return;const siblings=tasks.filter(t=>t.status===task.status);const i=siblings.findIndex(t=>t.id===task.id);$('card-up').disabled=i<=0;$('card-down').disabled=i===siblings.length-1;}
function nudgeCard(direction){const task=tasks.find(t=>t.id===editing);if(!task)return;const siblings=tasks.filter(t=>t.status===task.status);const i=siblings.findIndex(t=>t.id===task.id),target=i+direction;if(target<0||target>=siblings.length)return;const before=direction<0?siblings[target].id:siblings[target+1]?.id||null;move(task.id,task.status,before);updatePositionControls();}

function isCompletedColumn(col){return col.completed??col.id==='done';}
function isCompletedTask(task){return columns.some(col=>col.id===task.status&&isCompletedColumn(col));}
function render(){updateSearchControl();const offsets=new Map([...$('board').querySelectorAll('.column')].map(n=>[n.dataset.status,n.querySelector('.cards').scrollTop]));renderTabs();renderFilters();const board=$('board');board.replaceChildren();const query=$('search').value.trim().toLowerCase();const visible=tasks.filter(t=>matchesTask(t,{query,project:$('project-filter').value,tag:$('tag-filter').value}));const filtered=!!(query||$('project-filter').value||$('tag-filter').value);$('clear-filters').hidden=!filtered;$('filter-count').textContent=filtered?`显示 ${visible.length} / ${tasks.length} 件`:'';for(const col of columns){const section=el('section',`column ${isCompletedColumn(col)?'done':col.id==='doing'?'doing':''}`);section.setAttribute('aria-label',col.label);section.dataset.status=col.id;const heading=el('div','column-heading');heading.append(el('span','dot'),el('h2','',col.label),el('span','count',String(visible.filter(t=>t.status===col.id).length)));if(isCompletedColumn(col)){const badge=el('span','completed-column-badge','✓');badge.title='完成列';badge.setAttribute('aria-label','完成列');heading.append(badge);}const add=el('button','add-icon','＋');add.setAttribute('aria-label',`添加${col.label}事项`);add.onclick=()=>openEditor(null,col.id);heading.append(add);const settings=el('button','group-settings','···');settings.setAttribute('aria-label',`设置分组：${col.label}`);settings.onclick=()=>openGroupEditor(col.id);heading.insertBefore(settings,add);heading.querySelector('h2').ondblclick=()=>openGroupEditor(col.id);section.append(heading);const cards=el('div','cards');const items=visible.filter(t=>t.status===col.id);for(const t of items){const card=el('article','card');card.draggable=true;card.dataset.taskId=t.id;card.tabIndex=0;card.setAttribute('aria-label',`编辑：${t.title}`);const top=el('div','card-top');top.append(el('h3','',t.title),el('span','card-menu','⠿'));card.append(top);if(t.notes)card.append(el('p','',t.notes));if(t.tags?.length){const tags=el('div','card-tags');for(const tag of t.tags)tags.append(el('span',`tag-chip tag-color-${tagColor(tag)}`,tag));card.append(tags);}if(t.project){const badge=el('div','project-chip',`▱ ${t.project}`);badge.title=t.project;
 if(t.project.startsWith('【家装】'))badge.style.setProperty('--project-hue','155')
 if(t.project.startsWith('【工装】'))badge.style.setProperty('--project-hue','215')
 if(linked(t.project)){
  badge.setAttribute('role','button');badge.tabIndex=0;badge.title='查看排期或流程 · '+t.project
  badge.onclick=e=>{
   e.stopPropagation()
   const source=sources.find(s=>linksOf(activeBoard).get(s.id)===t.project)
   if(source?.rowId)parent.postMessage({type:'liubai-suite:locate',id:source.id},'https://sange0613.github.io')
   else if(source?.id.startsWith('flowline:'))window.open('https://sange0613.github.io/flowline-dashboard/?dashboard=1#project='+encodeURIComponent(source.id.slice(9)),'_blank','noopener')
   else toast('暂未读取到该项目，请检查同步状态')
  }
  badge.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();badge.click()}}
 }
 card.append(badge);}card.title=t.title;card.onclick=()=>openEditor(t.id);card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openEditor(t.id);}};card.ondragstart=e=>{if(e.target.closest('select')){e.preventDefault();return;}dragged=t.id;dragClientX=e.clientX;startDragScroll();e.dataTransfer.setData('text/plain',t.id);e.dataTransfer.effectAllowed='move';card.classList.add('dragging');};card.ondragend=finishDrag;cards.append(card);}if(!items.length)cards.append(el('div','empty',filtered?'没有匹配的事项':'还没有事项，留一点空白。'));cards.scrollTop=0;section.append(cards);section.ondragover=e=>{if(dragged)showDropPosition(section,cards,e);};section.ondragleave=e=>{if(!section.contains(e.relatedTarget)){section.classList.remove('drag-over');if(cards.contains(dragMarker))dragMarker.remove();}};section.ondrop=e=>{e.preventDefault();const id=dragged;dragMarker?.remove();const before=dropBefore(cards,e.clientY)?.dataset.taskId||null;clearDrag();if(id)move(id,col.id,before);};board.append(section);cards.scrollTop=offsets.get(col.id)||0;}const addColumn=el('button','add-column','＋ 添加状态');addColumn.onclick=()=>openGroupEditor();board.append(addColumn);$('progress').textContent=`已完成 ${visible.filter(isCompletedTask).length} / ${visible.length} 件`;}
function openEditor(id,status=columns[0].id){draftSource=null;editing=id;const t=tasks.find(t=>t.id===id);$('task-form').reset();draftProject=t?.project||(!t&&$('project-filter').value.startsWith('value:')?$('project-filter').value.slice(6):'');$('project-input').value='';renderProjectOptions();draftTags=[...(t?.tags||(!t&&$('tag-filter').value.startsWith('value:')?[$('tag-filter').value.slice(6)]:[]))];draftColumns=[];$('new-status-row').hidden=true;$('created-at').value=t?toLocalInput(t.createdAt):'';$('created-time-display').textContent=t?(t.createdAt?new Date(t.createdAt).toLocaleString('zh-CN',{hour12:false}):'未记录'):'保存时自动记录';$('created-hint').textContent=t&&!t.createdAt?'旧事项未记录创建时间，可手动补填。':'自动记录，可手动修改。';renderDraftTags();$('status').replaceChildren(...columns.map(c=>{const o=el('option','',c.label);o.value=c.id;return o;}));$('dialog-title').textContent=t?'编辑事项':'新建事项';$('title').value=t?.title||'';$('notes').value=t?.notes||'';$('status').value=t?.status||status;$('due').value=t?.due||'';$('delete').hidden=!t;updatePositionControls();$('editor').showModal();$('title').focus();}
$('task-form').onsubmit=e=>{e.preventDefault();const title=$('title').value.trim();if(!title){$('title').setCustomValidity('请填写事项名称');$('title').reportValidity();return;}if($('project-input').value.trim()&&!addProject())return;if($('tag-input').value.trim()&&!addDraftTag())return;const previous=tasks.find(t=>t.id===editing);const createdAt=editing?(previous?.createdAt??null):new Date().toISOString();const catalog=[...new Set([...(activeBoard.tagOptions||[]),...draftTags])];if(catalog.length>1000){toast('当前看板标签最多 1000 个');return;}const project=draftProject;const projects=[...new Set([...(activeBoard.projectOptions||[]),...(project?[project]:[])])];if(projects.length>1000){toast('当前看板项目最多 1000 个');return;}const next={project,createdAt,tags:[...draftTags],id:editing||uid(),title,notes:$('notes').value.trim(),status:$('status').value,due:$('due').value,sample:false};if(!validTask(next)){toast('请检查事项内容和日期。');return;}const i=tasks.findIndex(t=>t.id===editing);if(i>=0)tasks[i]=next;else tasks.push(next);columns.push(...draftColumns);activeBoard.tagOptions=catalog;activeBoard.projectOptions=projects;if(draftSource && draftSource.name===project)setLink(activeBoard,draftSource);persist();$('editor').close();};
$('title').oninput=()=>$('title').setCustomValidity('');
for(const id of ['cancel','close'])$(id).onclick=()=>$('editor').close();
$('editor').addEventListener('click',e=>{if(e.target!==$('editor'))return;const r=$('editor').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('editor').close();});
$('delete').onclick=()=>{if(recycleTask(editing))$('editor').close();};
$('undo').onclick=()=>{const action=undoAction;undoAction=null;if(action)action();$('toast').hidden=true;};
function closeSearch(){ $('search-popover').hidden=true;$('search-toggle').setAttribute('aria-expanded','false'); }
function updateSearchControl(){const active=!!$('search').value.trim();$('search-toggle').classList.toggle('is-active',active);$('search-toggle').title=active?'正在搜索：'+$('search').value:'搜索事项';$('search-toggle').setAttribute('aria-label',active?'搜索事项，已有搜索条件':'搜索事项');}
$('search-toggle').onclick=()=>{const opening=$('search-popover').hidden;$('search-popover').hidden=!opening;$('search-toggle').setAttribute('aria-expanded',String(opening));if(opening){$('search').focus();$('search').select();}};
$('search-clear').onclick=()=>{$('search').value='';render();$('search').focus();};
$('search').onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();closeSearch();$('search-toggle').focus();}};
document.addEventListener('click',e=>{if(!$('header-search').contains(e.target))closeSearch();});
$('search').oninput=render;
$('export').onclick=()=>{const blob=new Blob([JSON.stringify({version:4,exportedAt:new Date().toISOString(),...workspace},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=el('a');a.href=url;a.download=`留白待办-${localDate()}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);$('more').open=false;};
$('import').onclick=()=>{$('more').open=false;$('import-file').click();};
$('import-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>10*1024*1024)throw Error('备份文件不能超过 10 MB');const parsed=JSON.parse(await file.text());let next;if(parsed.version===2||parsed.version===3||parsed.version===4)next=validateWorkspace(parsed);else if(parsed.version===1)next=validateWorkspace(initial(validate(parsed.tasks)));else throw Error('不支持此备份版本');if(parsed.migration?.source==='gogoscrum'){const added=next.boards.filter(b=>!workspace.boards.some(old=>old.id===b.id));if(!added.length){toast('此看板已经导入，未重复添加');return;}if(workspace.boards.length+added.length>100)throw Error('导入后看板数量超过 100 个');localStorage.setItem(IMPORT_BACKUP_KEY,JSON.stringify(workspace));const previous=workspace;workspace={boards:[...workspace.boards,...added],activeBoardId:added[0].id};useBoard(added[0].id);refreshImportRecovery();toast(`已追加导入 ${added.reduce((n,b)=>n+b.tasks.length,0)} 张卡片，原有看板已保留`,()=>{workspace=previous;useBoard(previous.activeBoardId);});return;}if(!confirm(`导入 ${next.boards.length} 个看板将替换当前所有看板。是否继续？`))return;const previous=workspace;workspace=next;useBoard(next.activeBoardId);toast('已导入备份',()=>{workspace=previous;useBoard(previous.activeBoardId);});}catch(err){toast(err instanceof SyntaxError?'无法读取，请选择留白导出的 JSON 备份。':err.message);}finally{e.target.value='';}};
$('clear-demo').onclick=()=>{$('more').open=false;const count=tasks.filter(t=>t.sample).length;if(!count){toast('没有需要清空的示例内容。');return;}if(!confirm(`清空 ${count} 件未修改的示例事项？`))return;const previous=tasks;tasks=tasks.filter(t=>!t.sample);persist();toast('示例内容已清空',()=>{tasks=previous;persist();});};
document.addEventListener('click',e=>{if(!$('more').contains(e.target))$('more').open=false;if(!$('board-settings').contains(e.target))$('board-settings').open=false;});
window.addEventListener('storage',e=>{if(e.key!==KEY)return;try{if($('editor').open||$('board-editor').open||$('group-editor').open||$('project-manager').open||$('board-delete').open){toast('另一窗口有更新，请保存编辑后刷新以查看。');return;}workspace=e.newValue===null?initial([]):validateWorkspace(JSON.parse(e.newValue));activeBoard=workspace.boards.find(b=>b.id===workspace.activeBoardId);tasks=activeBoard.tasks;columns=activeBoard.columns;undoAction=null;$('toast').hidden=true;render();}catch(err){toast('另一窗口的数据无法读取，请先导出当前备份。');}});
function isTrashBoard(b){return b.id.startsWith('recycle:');}
function renderTabs(){const tabs=$('board-tabs');tabs.replaceChildren();for(const b of workspace.boards.filter(b=>!isTrashBoard(b))){const tab=el('button','board-tab'+(b.id===activeBoard.id?' active':''),b.name);tab.setAttribute('role','tab');tab.setAttribute('aria-selected',String(b.id===activeBoard.id));tab.onclick=()=>useBoard(b.id);tab.ondblclick=()=>openBoardEditor(b.id);tabs.append(tab);}const add=el('button','board-tab add-board','＋ 新建看板');add.onclick=()=>openBoardEditor();tabs.append(add);}
let boardEditing=null;
function openBoardEditor(id){boardEditing=id||null;const b=workspace.boards.find(x=>x.id===id);$('board-dialog-title').textContent=b?'重命名看板':'新建看板';$('board-title').value=b?.name||'';$('board-editor').showModal();$('board-title').focus();}
$('board-form').onsubmit=e=>{e.preventDefault();const name=$('board-title').value.trim();if(!name)return;if(boardEditing){workspace.boards.find(b=>b.id===boardEditing).name=name;persist();}else{if(workspace.boards.length>=100){toast('最多可创建 100 个看板');return;}const b={id:uid(),name,columns:defaults.map(c=>({...c})),tagOptions:[],projectOptions:[],tasks:[]};workspace.boards.push(b);useBoard(b.id);}$('board-editor').close();};
$('board-cancel').onclick=()=>$('board-editor').close();$('rename-board').onclick=()=>{$('board-settings').open=false;openBoardEditor(activeBoard.id);};
let pendingBoardDelete=null;
$('delete-board').onclick=()=>{$('board-settings').open=false;if(workspace.boards.filter(b=>!isTrashBoard(b)).length===1){toast('至少保留一个看板');return;}pendingBoardDelete=activeBoard.id;$('board-delete-message').textContent=`输入看板名称「${activeBoard.name}」确认删除。此看板的 ${tasks.length} 张卡片也会移除。`;$('board-delete-name').value='';$('board-delete-confirm').disabled=true;$('board-delete').showModal();};
$('board-delete-name').oninput=()=>{const target=workspace.boards.find(b=>b.id===pendingBoardDelete);$('board-delete-confirm').disabled=!target||$('board-delete-name').value!==target.name;};
$('board-delete-cancel').onclick=()=>$('board-delete').close();
$('board-delete-form').onsubmit=e=>{e.preventDefault();const target=workspace.boards.find(b=>b.id===pendingBoardDelete);if(!target||$('board-delete-name').value!==target.name||workspace.boards.filter(b=>!isTrashBoard(b)).length===1)return;const previous=workspace;const oldId=target.id;workspace={boards:workspace.boards.filter(b=>b.id!==oldId),activeBoardId:''};$('board-delete').close();useBoard(workspace.boards.find(b=>!isTrashBoard(b)).id);toast('看板已删除',()=>{workspace=previous;useBoard(oldId);});};
let groupEditing=null;
function openGroupEditor(id){groupEditing=id||null;const col=columns.find(c=>c.id===id);$('group-dialog-title').textContent=col?'设置状态':'添加状态';$('group-title').value=col?.label||'';$('group-completed').checked=col?isCompletedColumn(col):false;$('group-delete').hidden=!col||columns.length===1;$('group-order').hidden=!col;$('group-left').disabled=!col||columns.indexOf(col)===0;$('group-right').disabled=!col||columns.indexOf(col)===columns.length-1;$('group-editor').showModal();$('group-title').focus();}
$('group-cancel').onclick=()=>$('group-editor').close();
$('group-form').onsubmit=e=>{e.preventDefault();const label=$('group-title').value.trim();if(!label)return;if(groupEditing){const col=columns.find(c=>c.id===groupEditing);col.label=label;col.completed=$('group-completed').checked;}else{if(columns.length>=30){toast('最多可添加 30 个分组');return;}columns.push({id:uid(),label,completed:$('group-completed').checked});}persist();$('group-editor').close();};
for(const [id,direction] of [['group-left',-1],['group-right',1]])$(id).onclick=()=>{const i=columns.findIndex(c=>c.id===groupEditing);const j=i+direction;if(j<0||j>=columns.length)return;[columns[i],columns[j]]=[columns[j],columns[i]];persist();$('group-left').disabled=j===0;$('group-right').disabled=j===columns.length-1;};
$('group-delete').onclick=()=>{const col=columns.find(c=>c.id===groupEditing);const target=columns.find(c=>c.id!==groupEditing);if(!target)return;const items=tasks.filter(t=>t.status===col.id);if(!confirm(`删除「${col.label}」分组？${items.length?`其中 ${items.length} 件事项将移到「${target.label}」。`:''}`))return;const previous=columns.map(c=>({...c}));items.forEach(t=>t.status=target.id);columns=columns.filter(c=>c.id!==col.id);activeBoard.columns=columns;persist();$('group-editor').close();toast('分组已删除',()=>{columns=previous;activeBoard.columns=columns;items.forEach(t=>t.status=col.id);persist();});};
render();
if(loadFailed){$('saved').textContent='○ 本机数据读取失败';toast('本机数据读取失败，原数据尚未覆盖。请先检查或导出备份。');}else if(storageAvailable)persist();
window.liubaiSuiteAdapter={
 read:()=>JSON.parse(JSON.stringify({...workspace,boards:workspace.boards.map(b=>({...b,tasks:b.tasks.filter(t=>!t.sample)}))})),
 seed:()=>suiteHadData?JSON.parse(JSON.stringify({...workspace,boards:workspace.boards.filter(b=>!b.tasks.length||!b.tasks.every(t=>t.sample)).map(b=>({...b,tasks:b.tasks.filter(t=>!t.sample)}))})):{boards:[],activeBoardId:''},
 apply(next){
  const selected=workspace.activeBoardId;
  const validated=validateWorkspace(next);
  if(validated.boards.some(b=>b.id===selected))validated.activeBoardId=selected;
  localStorage.setItem(KEY,JSON.stringify(validated));
  workspace=validated;activeBoard=workspace.boards.find(b=>b.id===workspace.activeBoardId);tasks=activeBoard.tasks;columns=activeBoard.columns;
  render();queueMicrotask(refreshLinkedNames);
 },
 busy:()=>Boolean(dragged||document.querySelector('dialog[open]')),
 subscribe:listener=>{
  window.addEventListener('liubai-workspace-change',listener)
  window.liubaiSuiteAdapter.listening=true
  if(editedDuringLoad)listener()
 },
 status:message=>{$('saved').textContent='● '+message;}
};
// A slow module download must not turn an early edit into a stale startup seed.
const openingSnapshot=window.liubaiSuiteAdapter.seed()
let editedDuringLoad=false
window.addEventListener('liubai-workspace-change',()=>{
 if(!window.liubaiSuiteAdapter.listening)editedDuringLoad=true
},{once:true})
window.liubaiSuiteAdapter.seed=()=>openingSnapshot
window.dispatchEvent(new Event('liubai-suite-adapter-ready'));

function renderTheme(){const dark=document.documentElement.dataset.theme==='dark';$('theme-toggle').textContent=dark?'☀ 浅色':'☾ 暗黑';$('theme-toggle').setAttribute('aria-label',dark?'切换到浅色模式':'切换到暗黑模式');document.querySelector('meta[name="theme-color"]').content=dark?'#191919':'#f7f8f5';}
$('theme-toggle').onclick=()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;try{localStorage.setItem('liubai-theme',next);}catch(e){}renderTheme();};
window.addEventListener('storage',e=>{if(e.key==='liubai-theme'){document.documentElement.dataset.theme=e.newValue==='light'?'light':'dark';renderTheme();}});renderTheme();

function toLocalInput(value){if(!value)return '';const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';const pad=n=>String(n).padStart(2,'0');return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;}
function tagColor(tag){let hash=0;for(const ch of tag)hash=(hash*31+ch.codePointAt(0))|0;return ((hash%7)+7)%7;}
function renderDraftTags(){const selected=$('selected-tags');selected.replaceChildren();for(const tag of draftTags){const chip=el('span',`tag-chip tag-color-${tagColor(tag)}`,tag);const remove=el('button','tag-remove','×');remove.type='button';remove.setAttribute('aria-label',`移除标签：${tag}`);remove.onclick=()=>{draftTags=draftTags.filter(t=>t!==tag);renderDraftTags();};chip.append(remove);selected.append(chip);}const options=$('tag-options');options.replaceChildren();const known=[...new Set([...(activeBoard.tagOptions||[]),...tasks.flatMap(t=>t.tags||[])])].reverse();for(const tag of known.filter(t=>!draftTags.includes(t))){const o=el('option');o.value=tag;options.append(o);}const suggestions=$('tag-suggestions');suggestions.replaceChildren();for(const tag of known.filter(t=>!draftTags.includes(t))){const b=el('button',`tag-chip tag-color-${tagColor(tag)}`,tag);b.type='button';b.setAttribute('aria-label',`选择标签：${tag}`);b.onclick=()=>{if(draftTags.length>=20){toast('每件事项最多添加 20 个标签');return;}draftTags.push(tag);renderDraftTags();};suggestions.append(b);}}
function addDraftTag(){const input=$('tag-input');const tag=input.value.trim();if(!tag)return true;if(tag.length>30){toast('标签名称最多 30 个字');return false;}if(!draftTags.includes(tag)){if(draftTags.length>=20){toast('每件事项最多添加 20 个标签');return false;}draftTags.push(tag);}input.value='';renderDraftTags();input.focus();return true;}
$('add-tag').onclick=addDraftTag;$('tag-input').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addDraftTag();}};
$('show-new-status').onclick=()=>{$('new-status-row').hidden=!$('new-status-row').hidden;if(!$('new-status-row').hidden)$('new-status-name').focus();};
function addDraftStatus(){const label=$('new-status-name').value.trim();if(!label)return;if(label.length>30){toast('状态名称最多 30 个字');return;}const existing=[...columns,...draftColumns].find(c=>c.label===label);if(existing){$('status').value=existing.id;}else{if(columns.length+draftColumns.length>=30){toast('最多添加 30 个状态');return;}const c={id:uid(),label};draftColumns.push(c);const o=el('option','',c.label);o.value=c.id;$('status').append(o);$('status').value=c.id;}$('new-status-name').value='';$('new-status-row').hidden=true;}
$('add-status').onclick=addDraftStatus;$('new-status-name').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addDraftStatus();}};


let sources=[],draftSource=null
function validLinks(raw){
 if(!Array.isArray(raw))return []
 return raw.slice(0,1000).filter(entry=>{
  try{const pair=JSON.parse(entry);return Array.isArray(pair)&&pair.length===2&&pair.every(v=>typeof v==='string'&&v)}
  catch{return false}
 })
}
function linksOf(board){return new Map((board.projectLinks||[]).map(entry=>JSON.parse(entry)))}
function setLink(board,source,detach=''){
 const links=linksOf(board)
 for(const [id,name] of links)if(name===(source?.name||detach))links.delete(id)
 if(source)links.set(source.id,source.name)
 board.projectLinks=Array.from(links,pair=>JSON.stringify(pair))
}
function linked(name){return [...linksOf(activeBoard).values()].includes(name)}
function refreshLinkedNames(){
 if(!sources.length||document.querySelector('dialog[open]')||dragged)return
 let changed=false
 const byId=new Map(sources.map(s=>[s.id,s]))
 for(const board of workspace.boards){
  if(!board.projectLinks?.length||isTrashBoard(board))continue
  for(const [id,old] of linksOf(board)){
   const source=byId.get(id)
   if(!source||source.cached||source.name===old||source.name.length>60)continue
   if(!board.projectOptions?.includes(old)||board.projectOptions.includes(source.name))continue
   board.projectOptions=board.projectOptions.map(n=>n===old?source.name:n)
   for(const t of board.tasks)if(t.project===old)t.project=source.name
   if(board===activeBoard)adjustProjectFilter(old,source.name)
   setLink(board,source)
   changed=true
  }
 }
 if(changed)persist()
}
let sourceStatus='正在读取项目…'
function projectName(input){
 const name=input.value.trim(),kind=input.parentElement.querySelector('.project-kind')?.value
 return !kind||!name?name:'【'+kind+'】'+name.replace(/^【(家装|工装)】/,'').trim()
}
function installProjectPicker(inputId,manager){
 const input=$(inputId),select=document.createElement('select')
 select.className='source-picker'
 select.setAttribute('aria-label',manager?'关联已有项目':'关联流程或设计项目')
 const kind=el('select','project-kind')
 kind.setAttribute('aria-label','项目类型')
 for(const label of ['不分类','家装','工装'])kind.add(new Option(label,label==='不分类'?'':label))
 input.before(kind)
 const create=el('button','sync-project primary','联动创建')
 create.type='button'
 input.parentElement.after(create,select)
 const row=input.parentElement,add=row.querySelector('button')
 const phone=matchMedia('(max-width: 600px)')
 const original={placeholder:input.placeholder}
 create.title='同时加入待办、项目流程和甘特图'
 add.classList.remove('primary')
 input.addEventListener('keydown',e=>{
  if(e.key!=='Enter'||e.isComposing||!input.value.trim())return
  e.preventDefault();e.stopImmediatePropagation()
  if(!manager&&projectNames().includes(projectName(input)))add.click()
  else create.click()
 },true)
 function layout(){
  row.classList.toggle('phone-project',phone.matches)
  input.placeholder=phone.matches?'项目名称':original.placeholder
  add.textContent='仅待办'
  create.setAttribute('aria-label','联动创建项目')
  row.append(create)
 }
 phone.addEventListener('change',layout)
 layout()
 create.onclick=()=>{
  const name=projectName(input)
  if(!input.value.trim()||name.length>60){input.focus();toast('请输入项目名称，含分类最多 60 字');return}
  if(projectNames().includes(name)||sources.some(s=>s.name===name)){toast('已有同名项目，请直接选择');return}
  if(projectNames().length>=1000){toast('当前看板项目最多 1000 个');return}
  const request=crypto.randomUUID(),board=activeBoard
  create.disabled=true
  const timer=setTimeout(()=>finish('未收到确认，请刷新检查项目列表'),8000)
  function finish(error){
   clearTimeout(timer);window.removeEventListener('message',receive);create.disabled=false
   if(error)toast(error)
  }
  function receive(e){
   if(e.source!==parent||e.origin!=='https://sange0613.github.io'||e.data?.type!=='liubai-suite:created'||e.data.request!==request)return
   finish(e.data.error)
   if(!e.data.project)return
   board.projectOptions=[...new Set([...(board.projectOptions||[]),name])]
   setLink(board,e.data.project);persist()
   if(board!==activeBoard)return
   input.value='';kind.value=''
   if(manager)renderProjectManager()
   else{draftSource=e.data.project;draftProject=name;renderProjectOptions()}
   refresh();toast('已创建项目，排期可在流程管理中填写')
  }
  window.addEventListener('message',receive)
  parent.postMessage({type:'liubai-suite:create-project',name,request},'https://sange0613.github.io')
 }
 function refresh(){
  select.replaceChildren(new Option(sources.some(s=>!s.completed)?'选择已有项目 · '+sources.filter(s=>!s.completed).length:'暂无可选项目 · '+sourceStatus,''))
  for(const s of sources.filter(s=>!s.completed))select.add(new Option(s.name+' · '+s.source,s.id))
  select.disabled=select.options.length===1
 }
 input.addEventListener('input',refresh)
 input.closest('dialog').addEventListener('close',()=>{input.value='';kind.value='';refresh()})
 select.onchange=()=>{
  const picked=sources.find(s=>s.id===select.value)
  if(!picked)return
  select.value=''
  if(picked.name.length>60){toast('项目名称超过 60 个字，请先缩短来源名称');return}
  const names=projectNames(),existing=linksOf(activeBoard).get(picked.id)
  if(existing&&existing!==picked.name){toast('该项目已关联为「'+existing+'」，请先检查同名项目');return}
  if(!names.includes(picked.name)&&names.length>=1000){toast('当前看板项目最多 1000 个');return}
  if(names.includes(picked.name)&&!existing&&!confirm('已有同名项目，是否将「'+picked.name+'」及其待办关联到这个来源？'))return
  input.value=''
  if(manager){
   activeBoard.projectOptions=[...new Set([...names,picked.name])]
   setLink(activeBoard,picked);persist();renderProjectManager()
  }else{
   draftSource=picked;draftProject=picked.name;renderProjectOptions()
  }
  refresh()
 }
 return refresh
}
if(parent!==window&&new URLSearchParams(location.search).has('suite')){
 const origin='https://sange0613.github.io'
 let workspaceReady=false
 window.addEventListener('message',event=>{
  if(event.origin===origin&&event.source===parent&&event.data?.type==='liubai-suite:state'&&window.liubaiSuiteAdapter.listening){
   workspaceReady=true
  }
 })
 window.addEventListener('message',event=>{
  if(event.origin!==origin||event.source!==parent||event.data?.type!=='liubai-suite:open-task')return
  const {board,id}=event.data
  let tries=0,waiting=0
  function locate(){
   if(document.querySelector('dialog[open]'))return
   if(!workspaceReady){
    if(++waiting<100)return setTimeout(locate,150)
    return toast('待办数据尚未就绪，请刷新后重试')
   }
   if(typeof event.data.projectId==='string'){
    const source=sources.find(item=>item.id===event.data.projectId)
    const dest=workspace.boards.find(b=>b.id===(board||activeBoard.id)&&!isTrashBoard(b))
    if(!source||!dest){
     if(++tries<20)return setTimeout(locate,250)
     return toast('暂未读取到项目或看板，请检查同步状态')
    }
    if(source.completed)return toast('当前任务已完结')
    const links=linksOf(dest)
    if([...links].some(([key,name])=>key!==source.id&&name===source.name))
      return toast('同名项目已关联其他排期，请先在项目管理中核对')
    if(dest.id!==activeBoard.id)useBoard(dest.id)
    openEditor(null)
    const picker=$('editor').querySelector('.source-picker')
    picker.value=source.id
    picker.dispatchEvent(new Event('change'))
    if(draftSource?.id!==source.id)$('editor').close()
    return
   }
   if(workspace.boards.some(b=>b.id===board&&!isTrashBoard(b)&&b.tasks.some(t=>t.id===id))){
    if(activeBoard.id!==board)useBoard(board)
    openEditor(id)
   }else if(++tries<20)setTimeout(locate,250)
   else toast('待办尚未同步或已移除')
  }
  locate()
 })
 const pendingSteps=new Map()
 function renderSteps(){
  const now=new Date(),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-')
  const entries=sources.flatMap(source=>(source.work||[]).map(work=>({source,work})))
   .sort((a,b)=>(a.work.due||'9999').localeCompare(b.work.due||'9999'))
  const list=$('current-steps')
  list.replaceChildren()
  $('project-work').hidden=!entries.length
  $('step-count').textContent=String(entries.length)
  for(const {source,work} of entries){
   const key=JSON.stringify([source.id,work.flowId,work.stageId,work.taskId])
   const row=el('div','flow-step'),check=el('button','step-check','○')
   check.setAttribute('aria-label','完成 '+source.name+' · '+work.text)
   check.disabled=source.cached||pendingSteps.has(key)
   check.title=source.cached?'等待最新流程':'完成这项流程任务'
   check.onclick=()=>{
    if(check.disabled)return
    const request=crypto.randomUUID()
    check.disabled=true
    check.textContent='…'
    pendingSteps.set(key,request)
    const timer=setTimeout(()=>finish('请检查最新流程进度后再试'),9000)
    function finish(error){
     clearTimeout(timer)
     window.removeEventListener('message',receive)
     pendingSteps.delete(key)
     if(error){toast(error);renderSteps();return}
     check.textContent='✓'
     toast('已记录，进度跟随项目流程更新')
    }
    function receive(e){
     if(e.source===parent&&e.origin===origin&&e.data?.type==='liubai-suite:step-result'&&e.data.request===request)finish(e.data.error)
    }
    window.addEventListener('message',receive)
    parent.postMessage({type:'liubai-suite:finish-step',id:source.id,request,work},origin)
   }
   const open=el('button','step-name')
   open.title='查看项目排期 · '+work.text
   open.append(el('strong','',work.text),el('small','',source.name+(work.text===work.stage?'':' · '+work.stage)))
   open.onclick=()=>parent.postMessage({type:'liubai-suite:locate',id:source.id},origin)
   const due=el('time',work.due&&work.due<today?'late':'',!work.due?'待排期':work.due===today?'今天':work.due.slice(5))
   row.append(check,open,due)
   list.append(row)
  }
 }
 const refreshEditor=installProjectPicker('project-input',false)
 const refreshManager=installProjectPicker('manager-project-name',true)
 window.addEventListener('message',event=>{
  if(event.origin!==origin||event.source!==parent||event.data?.type!=='liubai-suite:projects'||!Array.isArray(event.data.projects))return
  sourceStatus=event.data.status||'暂无项目'
  sources=event.data.projects.filter(s=>s&&typeof s.id==='string'&&typeof s.name==='string'&&s.name)
  renderSteps();refreshEditor();refreshManager();refreshLinkedNames()
 })
 for(const dialog of [$('editor'),$('project-manager')]){
  dialog.addEventListener('close',()=>queueMicrotask(refreshLinkedNames))
 }
 parent.postMessage({type:'liubai-suite:projects-ready'},origin)
}
function projectNames(){return [...new Set([...(activeBoard.projectOptions||[]),...tasks.map(t=>t.project).filter(Boolean)])];}
function renderProjectOptions(){
 const selected=$('selected-project');selected.replaceChildren();if(draftProject){const chip=el('span','project-chip',`▱ ${draftProject}${draftSource||linked(draftProject)?" · 已关联":""}`);const remove=el('button','tag-remove','×');remove.type='button';remove.setAttribute('aria-label',`移除项目：${draftProject}`);remove.onclick=()=>{draftSource=null;draftProject='';renderProjectOptions();};chip.append(remove);selected.append(chip);}
 const list=$('project-options');list.replaceChildren();const suggestions=$('project-suggestions');suggestions.replaceChildren();for(const name of projectNames().reverse()){if(sources.some(s=>s.completed&&linksOf(activeBoard).get(s.id)===name))continue;const o=el('option');o.value=name;list.append(o);if(name===draftProject)continue;const button=el('button','project-chip',`▱ ${name}`);button.type='button';button.title=name;button.setAttribute('aria-label',`选择项目：${name}`);button.onclick=()=>{draftSource=null;draftProject=name;$('project-input').value='';renderProjectOptions();};suggestions.append(button);}
}
function addProject(){const input=$('project-input');const name=projectName(input);if(!name)return true;if(name.length>60){toast('项目名称最多 60 个字');return false;}const names=projectNames();if(!names.includes(name)){if(names.length>=1000){toast('当前看板项目最多 1000 个');return false;}activeBoard.projectOptions=[...names,name];persist();}draftSource=null;draftProject=name;input.value='';renderProjectOptions();input.focus();return true;}
$('add-project').onclick=addProject;$('project-input').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addProject();}};
function fillFilter(id,allLabel,noneLabel,names){const select=$(id);const current=select.value;select.replaceChildren();for(const [value,label] of [['',allLabel],['none',noneLabel],...(id==='project-filter'?['家装','工装'].map(k=>['kind:'+k,k+' · 全部']):[]),...names.map(n=>['value:'+n,n])]){const o=el('option','',label);o.value=value;select.append(o);}select.value=[...select.options].some(o=>o.value===current)?current:'';select.classList.toggle('has-filter',!!select.value);}
function renderFilters(){fillFilter('project-filter','全部项目','未设置项目',projectNames());fillFilter('tag-filter','全部标签','无标签',[...new Set([...(activeBoard.tagOptions||[]),...tasks.flatMap(t=>t.tags||[])])]);}
for(const id of ['project-filter','tag-filter'])$(id).onchange=render;
$('clear-filters').onclick=()=>{$('project-filter').value='';$('tag-filter').value='';$('search').value='';render();};

function renderProjectManager(){const names=projectNames();$('project-manager-hint').textContent=`${activeBoard.name} · ${names.length} 个项目。修改名称会同步到关联卡片。`;const list=$('project-manager-list');list.replaceChildren();if(!names.length)list.append(el('p','manager-empty','还没有项目，在上方添加一个。'));for(const name of names){const row=el('div','project-manager-row');const content=el('div','project-manager-content');const input=el('input');input.type='text';input.value=name;input.maxLength=60;input.setAttribute('aria-label',`项目名称：${name}`);const count=tasks.filter(t=>t.project===name).length;content.append(input,el('span','manager-count',`${count} 张关联卡片${linked(name)?" · 已关联":""}`));const save=el('button','secondary','保存');save.type='button';save.setAttribute('aria-label',`保存项目名称：${name}`);save.onclick=()=>renameProject(name,input.value);input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();renameProject(name,input.value);}};const remove=el('button','danger','删除');remove.type='button';remove.setAttribute('aria-label',`删除项目：${name}`);remove.onclick=()=>deleteProject(name);row.append(content,save,remove);list.append(row);}}
function adjustProjectFilter(oldName,newName){if($('project-filter').value!=='value:'+oldName)return;if(!newName){$('project-filter').value='';return;}const option=el('option','',newName);option.value='value:'+newName;$('project-filter').append(option);$('project-filter').value=option.value;}
function renameProject(oldName,value){const name=value.trim();if(!name){toast('项目名称不能为空');return;}if(name.length>60){toast('项目名称最多 60 个字');return;}if(name===oldName)return;if(projectNames().includes(name)){toast('已有同名项目，请使用其他名称');return;}if(linked(oldName)&&!confirm('在待办中改名会解除项目关联，不会修改来源项目。继续吗？'))return;const items=tasks.filter(t=>t.project===oldName);const previousLinks=activeBoard.projectLinks;setLink(activeBoard,null,oldName);const previous=[...projectNames()];activeBoard.projectOptions=previous.map(p=>p===oldName?name:p);items.forEach(t=>t.project=name);if(draftProject===oldName)draftProject=name;adjustProjectFilter(oldName,name);persist();renderProjectManager();toast(`已同步更新 ${items.length} 张卡片`,()=>{activeBoard.projectLinks=previousLinks;activeBoard.projectOptions=previous;items.forEach(t=>t.project=oldName);if(draftProject===name)draftProject=oldName;adjustProjectFilter(name,oldName);persist();if($('project-manager').open)renderProjectManager();});}
function deleteProject(name){const items=tasks.filter(t=>t.project===name);if(!confirm(`删除项目「${name}」？${items.length?`其中 ${items.length} 张卡片将变为未设置项目，卡片内容和标签会保留。`:'卡片内容不会删除。'}`))return;const previousLinks=activeBoard.projectLinks;setLink(activeBoard,null,name);const previous=[...projectNames()];activeBoard.projectOptions=previous.filter(p=>p!==name);items.forEach(t=>t.project='');if(draftProject===name)draftProject='';adjustProjectFilter(name,'');persist();renderProjectManager();toast('项目已删除，卡片内容已保留',()=>{activeBoard.projectLinks=previousLinks;activeBoard.projectOptions=previous;items.forEach(t=>t.project=name);persist();if($('project-manager').open)renderProjectManager();});}
$('manage-projects').onclick=()=>{$('board-settings').open=false;renderProjectManager();$('manager-project-name').value='';$('project-manager').showModal();};$('project-manager-close').onclick=()=>$('project-manager').close();
function createManagedProject(){const input=$('manager-project-name');const name=projectName(input);if(!name)return;if(name.length>60){toast('项目名称最多 60 个字');return;}if(projectNames().includes(name)){toast('项目已存在，可直接使用');return;}if(projectNames().length>=1000){toast('当前看板项目最多 1000 个');return;}activeBoard.projectOptions=[...projectNames(),name];persist();renderProjectManager();input.value='';input.focus();}
$('manager-add-project').onclick=createManagedProject;$('manager-project-name').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();createManagedProject();}};

const HEADER_LABEL_KEY='liubai-header-label';
function applyHeaderLabel(text){$('header-label').textContent=text||'个人待办';$('header-label').title='点击修改：'+(text||'个人待办');}
try{applyHeaderLabel(localStorage.getItem(HEADER_LABEL_KEY));}catch(e){applyHeaderLabel('个人待办');}
let cancelHeaderLabel=false;
$('header-label').onclick=()=>{cancelHeaderLabel=false;$('header-label-input').value=$('header-label').textContent;$('header-label').hidden=true;$('header-label-input').hidden=false;$('header-label-input').focus();$('header-label-input').select();};
function finishHeaderLabel(){const input=$('header-label-input');if(input.hidden)return;if(!cancelHeaderLabel){const label=input.value.trim().slice(0,40)||'个人待办';applyHeaderLabel(label);try{localStorage.setItem(HEADER_LABEL_KEY,label);}catch(e){toast('自定义文字暂未保存，请检查浏览器存储');}}input.hidden=true;$('header-label').hidden=false;}
$('header-label-input').onblur=finishHeaderLabel;$('header-label-input').onkeydown=e=>{if(e.isComposing)return;if(e.key==='Enter'){e.preventDefault();finishHeaderLabel();$('header-label').focus();}else if(e.key==='Escape'){e.preventDefault();cancelHeaderLabel=true;finishHeaderLabel();$('header-label').focus();}};
window.addEventListener('storage',e=>{if(e.key===HEADER_LABEL_KEY&&$('header-label-input').hidden)applyHeaderLabel(e.newValue);});

const CARD_VIEW_KEY='liubai-card-view';
function setCardView(value,save=false){const mode=value==='mini'?'mini':'standard';$('card-view').value=mode;$('board').classList.toggle('mini',mode==='mini');if(save){try{localStorage.setItem(CARD_VIEW_KEY,mode);}catch(e){toast('显示样式暂未保存');}}}
try{setCardView(localStorage.getItem(CARD_VIEW_KEY));}catch(e){setCardView('standard');}
$('card-view').onchange=()=>setCardView($('card-view').value,true);
window.addEventListener('storage',e=>{if(e.key===CARD_VIEW_KEY)setCardView(e.newValue);});

$('card-up').onclick=()=>nudgeCard(-1);$('card-down').onclick=()=>nudgeCard(1);




function finishDrag(e){if(!dragged){clearDrag();return;}const target=document.elementFromPoint(e.clientX,e.clientY);const section=target?.closest('#board .column');if(section&&e.clientX>0&&e.clientY>0){const cards=section.querySelector('.cards');const before=dropBefore(cards,e.clientY)?.dataset.taskId||null;const id=dragged;clearDrag();move(id,section.dataset.status,before);}else clearDrag();}
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&dragged)clearDrag();},true);

function refreshImportRecovery(){try{$('restore-import').hidden=!localStorage.getItem(IMPORT_BACKUP_KEY);}catch(e){$('restore-import').hidden=true;}}
$('restore-import').onclick=()=>{try{const raw=localStorage.getItem(IMPORT_BACKUP_KEY);if(!raw){toast('没有导入前备份');return;}const previous=validateWorkspace(JSON.parse(raw));if(!confirm('恢复到上次导入前的看板？当前内容也会保存，方便再次恢复。'))return;localStorage.setItem(IMPORT_BACKUP_KEY,JSON.stringify(workspace));workspace=previous;useBoard(previous.activeBoardId);$('more').open=false;toast('已恢复导入前的看板');}catch(e){toast('恢复失败：'+e.message);}};refreshImportRecovery();


function recycleTask(id){
 const index=tasks.findIndex(t=>t.id===id);if(index<0)return false;
 const trashId='recycle:'+activeBoard.id;let trash=workspace.boards.find(b=>b.id===trashId);
 if(!trash){if(workspace.boards.length>=100){toast('看板数量已达上限，请先导出备份');return false;}trash={id:trashId,name:activeBoard.name,columns:columns.map(c=>({...c})),tasks:[],tagOptions:[],projectOptions:[]};workspace.boards.push(trash);}
 const task=tasks[index];if(!trash.columns.some(c=>c.id===task.status))trash.columns.push({...columns.find(c=>c.id===task.status)});
 trash.tasks=trash.tasks.filter(t=>t.id!==id);trash.tasks.push({...task,tags:[...(task.tags||[])]});tasks.splice(index,1);persist();toast('已移入回收站',()=>restoreRecycled(trashId,id));return true;
}
function restoreRecycled(trashId,id){
 const trash=workspace.boards.find(b=>b.id===trashId),task=trash?.tasks.find(t=>t.id===id);if(!task)return;
 const boardId=trashId.slice(8);let target=workspace.boards.find(b=>b.id===boardId);
 if(!target){if(workspace.boards.length>=100){toast('看板数量已达上限');return;}target={id:boardId,name:trash.name,columns:trash.columns.map(c=>({...c})),tasks:[],projectOptions:[],tagOptions:[]};workspace.boards.push(target);}
 if(target.tasks.some(t=>t.id===id)){toast('原看板已有此事项，未覆盖');return;}
 target.tasks.push({...task,status:target.columns.some(c=>c.id===task.status)?task.status:target.columns[0].id});trash.tasks=trash.tasks.filter(t=>t.id!==id);persist();renderRecycleBin();toast('已恢复到「'+target.name+'」');
}
function renderRecycleBin(){const list=$('recycle-list');list.replaceChildren();let count=0;for(const board of workspace.boards.filter(isTrashBoard)){for(const task of board.tasks){count++;const row=el('div','recycle-row');const content=el('div','recycle-content');content.append(el('strong','',task.title),el('small','',board.name+' · '+(task.project||'未设置项目')));const restore=el('button','secondary','恢复');restore.type='button';restore.onclick=()=>restoreRecycled(board.id,task.id);row.append(content,restore);list.append(row);}}if(!count)list.append(el('p','manager-empty','回收站是空的'));$('recycle-count').textContent=count+' 件事项';}
$('open-recycle').onclick=()=>{$('board-settings').open=false;renderRecycleBin();$('recycle-bin').showModal();};$('close-recycle').onclick=()=>$('recycle-bin').close();

document.documentElement.dataset.interfaceFont='pingfang';
