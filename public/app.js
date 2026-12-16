const $ = s => document.querySelector(s);
const state = { user:null, data:{}, page:"dashboard", editing:null, toastTimer:null };
const config = {
  assets:{title:"Fixed assets",subtitle:"Register and track individually identifiable company property.",prefix:"AST",fields:[
    ["name","Asset name","text",true],["category","Category","select",true,["IT & Office","Drone Hardware","RF & Communication","Tools & Equipment","Electronics","Other"]],["model","Make / model","text"],["serialNumber","Serial number","text"],["purchaseDate","Purchase date","date"],["purchaseCost","Purchase cost (₹)","number"],["vendor","Vendor","text"],["warrantyExpiry","Warranty expiry","date"],["location","Location / bin","text"],["assignedTo","Assigned to","text"],["projectId","Project","text"],["condition","Condition","select",false,["New","Good","Needs repair","Damaged","Retired"]],["notes","Notes","textarea"]]},
  stock:{title:"Consumable stock",subtitle:"Track quantities, reorder levels, stock inward and outward.",prefix:"STK",fields:[
    ["name","Item name","text",true],["sku","SKU / part number","text"],["category","Category","select",true,["Electronic Components","Drone Hardware","RF & Communication","Fasteners & Cables","Packaging","Office Supplies","Other"]],["unit","Unit","select",true,["pcs","set","meter","kg","box","roll","liter"]],["quantity","Available quantity","number",true],["reorderLevel","Reorder level","number"],["unitCost","Unit cost (₹)","number"],["location","Bin / location","text"],["vendor","Preferred vendor","text"],["notes","Notes","textarea"]]},
  movements:{title:"Stock movements",subtitle:"A traceable ledger of every inward, outward, return and adjustment.",prefix:"MOV",fields:[
    ["stockId","Stock item ID","select",true,[]],["type","Movement type","select",true,["Inward","Outward","Return","Adjustment"]],["quantity","Quantity / counted quantity","number",true],["reference","Reference / challan / invoice","text"],["project","Project / allocation reference","text"],["notes","Notes","textarea"]]},
  locations:{title:"Locations & bins",subtitle:"Map office, racks, shelves, cabinets and numbered storage bins.",prefix:"LOC",fields:[
    ["name","Location name / bin number","text",true],["type","Location type","select",true,["Site","Room","Rack","Shelf","Cabinet","Bin","Drawer","Other"]],["parentId","Parent location ID","text"],["capacity","Capacity / description","text"],["notes","Notes","textarea"]]},
  projects:{title:"Projects",subtitle:"Track company projects and allocate assets or stock.",prefix:"PRJ",fields:[
    ["name","Project name","text",true],["code","Project code","text"],["owner","Project owner","text"],["status","Status","select",true,["Planning","Active","On hold","Completed","Cancelled"]],["startDate","Start date","date"],["endDate","Target end date","date"],["notes","Notes","textarea"]]},
  procurement:{title:"Procurement",subtitle:"Purchase orders, vendors, invoices and warranty records.",prefix:"PO",fields:[
    ["poNumber","PO number","text"],["vendor","Vendor name","text",true],["description","Purchase description","text",true],["orderDate","Order date","date"],["amount","Total amount (₹)","number"],["invoiceNumber","Invoice number","text"],["invoiceFile","Invoice file name / reference","text"],["paymentStatus","Payment status","select",false,["Pending","Partially paid","Paid"]],["warrantyExpiry","Warranty expiry","date"],["status","Order status","select",false,["Requested","Ordered","Received","Cancelled"]],["notes","Notes","textarea"]]},
  maintenance:{title:"Maintenance",subtitle:"Schedule maintenance tasks, repairs, servicing and calibration.",prefix:"MNT",fields:[
    ["title","Task / equipment","text",true],["assetId","Asset ID","text"],["taskType","Task type","select",true,["Preventive","Corrective repair","Calibration","Inspection","Battery health","Other"]],["priority","Priority","select",true,["Low","Medium","High","Critical"]],["dueDate","Due date","date"],["assignedTo","Assigned to","text"],["status","Status","select",true,["Open","In progress","Completed","Overdue","Cancelled"]],["recurrence","Recurrence","select",false,["None","Weekly","Monthly","Quarterly","Half-yearly","Yearly"]],["cost","Estimated / actual cost (₹)","number"],["notes","Work notes","textarea"]]}
};
const titles={dashboard:"Overview",assets:"Fixed assets",stock:"Consumable stock",movements:"Stock movements",locations:"Locations & bins",projects:"Projects",procurement:"Procurement",maintenance:"Maintenance",activity:"Audit activity"};
async function api(route,options={}) {
  const res=await fetch(`/api/${route}`,{credentials:"same-origin",headers:{"Content-Type":"application/json",...(options.headers||{})},...options});
  const data=await res.json().catch(()=>({error:"Unexpected server response"}));
  if(!res.ok) throw Object.assign(new Error(data.error||`Request failed (${res.status})`),{status:res.status});
  return data;
}
function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove("show"),2800)}
function esc(value=""){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function money(v){return "₹"+Number(v||0).toLocaleString("en-IN",{maximumFractionDigits:2})}
function date(v){if(!v)return "—";const d=new Date(v);return isNaN(d)?"—":d.toLocaleDateString("en-IN")}
function tag(value){const s=String(value||"—");const cls=/completed|paid|good|received|active/i.test(s)?"good":/overdue|critical|damaged|cancelled|retired/i.test(s)?"bad":/pending|high|in progress|needs repair|on hold/i.test(s)?"warn":"";return `<span class="tag ${cls}">${esc(s)}</span>`}
function setUser(user){state.user=user;$("#userName").textContent=user.displayName||user.username;$("#userRole").textContent=user.role;$("#userAvatar").textContent=(user.displayName||user.username).slice(0,1).toUpperCase()}
async function login(e){
 e.preventDefault();
 const button=$("#loginForm button");
 const error=$("#loginError");
 error.textContent="";
 const body={username:$("#username").value,password:$("#password").value};
 button.disabled=true;
 try{
   const result=await api("login",{method:"POST",body:JSON.stringify(body)});
   $("#loginForm").reset();
   setUser(result.user);
   await loadData();
   showApp();
   toast("Welcome to Aerovhyn Inventory");
 }catch(err){error.textContent=err.message}
 finally{button.disabled=false}
}
function showApp(){
 $("#loginView").classList.add("hidden");$("#appView").classList.remove("hidden");renderPage()}
function showLogin(){$("#appView").classList.add("hidden");$("#loginView").classList.remove("hidden")}
const recentAssetChanges = new Map();
let activeRefresh=null;
let pendingAsset = null;

function mergeAssetChanges(rows) {
 const merged = rows.slice();
 for (const [id, change] of recentAssetChanges) {
   const index = merged.findIndex(row => row.id === id);
   const current = merged[index];
   if (Date.now() >= change.expires || (change.record ? current && current.updatedAt >= change.record.updatedAt : !current)) {
     recentAssetChanges.delete(id);
     continue;
   }
   if (!change.record) merged.splice(index, 1);
   else if (index < 0) merged.unshift(change.record);
   else merged[index] = change.record;
 }
 return merged;
}

async function loadData(){
 const user=state.user;
 const data=await api("bootstrap");
 if(state.user!==user)return;
 data.assets=mergeAssetChanges(data.assets);
 state.data=data;
}

function redrawPage(){
 const search=$("#tableSearch");
 const wrap=$(".table-wrap");
 const left=wrap?.scrollLeft||0;
 const top=window.scrollY;
 const focused=search && document.activeElement===search;
 const expanded=[...document.querySelectorAll("details[open]")].map(item=>item.dataset.event);
 renderPage();
 const next=$("#tableSearch");
 if(search && next){
   next.value=search.value;
   next.dispatchEvent(new Event("input",{bubbles:true}));
   if(focused){
     next.focus({preventScroll:true});
     next.setSelectionRange(search.selectionStart,search.selectionEnd);
   }
 }
 if(wrap && $(".table-wrap"))$(".table-wrap").scrollLeft=left;
 document.querySelectorAll("details").forEach(item=>{item.open=expanded.includes(item.dataset.event)});
 window.scrollTo(0,top);
}

function clearSession(){
 activeRefresh?.abort();
 state.user=null;
 state.data={};
 state.editing=null;
 pendingAsset=null;
 recentAssetChanges.clear();
 $("#recordDialog").close();
 $("#pageContent").replaceChildren();
 $("#sidebar").classList.remove("open");
 state.page="dashboard";
 document.querySelectorAll(".nav-item").forEach(button=>button.classList.toggle("active",button.dataset.page==="dashboard"));
 showLogin();
}

async function refreshPage(manual=false){
 const {user,page,data}=state;
 if(!user || pendingAsset || document.hidden || $("#appView").classList.contains("hidden"))return;
 if(activeRefresh && !manual)return;
 activeRefresh?.abort();
 const controller=new AbortController();
 activeRefresh=controller;
 const timeout=setTimeout(()=>controller.abort(),12000);
 try{
   const version=!manual && data.activityVersion && ["activity","dashboard"].includes(page)
     ? "?version="+encodeURIComponent(data.activityVersion):"";
   const result=await api("sync/"+page+version,{signal:controller.signal});
   if(controller.signal.aborted || state.user!==user || state.page!==page || state.data!==data)return;
   if(result.user.id!==user.id || result.user.role!==user.role){clearSession();return}
   const updates=result.data;
   if(updates.assets)updates.assets=mergeAssetChanges(updates.assets);
   if(page==="activity" && updates.activity && data.activity.length>=25){
     const last=updates.activity.at(-1);
     const overlap=data.activity.findIndex(row=>row.id===last?.id);
     if(overlap>=0){
       updates.activity.push(...data.activity.slice(overlap+1));
       updates.activityNext=data.activityNext;
     }
   }
   const changed=Object.keys(updates).some(key=>JSON.stringify(data[key])!==JSON.stringify(updates[key]));
   if(changed){
     Object.assign(data,updates);
     redrawPage();
   }
   if(manual)toast("Data refreshed");
 }catch(error){
   if(error.status===401 && state.user===user)clearSession();
   else if(manual)toast(error.message);
 }finally{
   clearTimeout(timeout);
   if(activeRefresh===controller)activeRefresh=null;
 }
}
setInterval(()=>refreshPage(),500);
document.addEventListener("visibilitychange",()=>{
 if(document.hidden)activeRefresh?.abort();
 else refreshPage();
});
const sessions=typeof BroadcastChannel==="function"?new BroadcastChannel("avhyn-session"):null;
if(sessions)sessions.onmessage=event=>{if(event.data==="logout")clearSession()};
async function logout(){
 const button=$("#logoutBtn");
 button.disabled=true;
 try{
   await api("logout",{method:"POST",body:"{}"});
   clearSession();
   sessions?.postMessage("logout");
 }catch(error){toast("Logout failed. Please try again.")}
 finally{button.disabled=false}
}
function go(page){
 activeRefresh?.abort();
 activeRefresh=null;
 state.page=page;
 $("#sidebar").classList.remove("open");
 document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
 renderPage();
 if(!matchMedia("(prefers-reduced-motion: reduce)").matches){
   $("#pageContent").animate([{opacity:0.45,transform:"translateY(5px)"},{opacity:1,transform:"translateY(0)"}],{duration:190,easing:"ease-out"});
 }
 refreshPage();
}
function pageHead(title,subtitle,button=""){return `<div class="page-head"><div><h3>${title}</h3><p>${subtitle}</p></div><div class="head-actions">${button}</div></div>`}
function glyph(name){
 return `<svg class="glyph" aria-hidden="true"><use href="/icons.svg#${name}"></use></svg>`;
}

function inventoryValue(assets,stock){
 const fixed=assets.reduce((total,row)=>total+Number(row.purchaseCost||0),0);
 const supplies=stock.reduce((total,row)=>total+Number(row.quantity||0)*Number(row.unitCost||0),0);
 const total=fixed+supplies;
 const share=total>0 && fixed>=0 && supplies>=0 ? fixed/total*100 : null;
 return `<section class="valuation">
     <div class="valuation-copy">
       <h3>Inventory value</h3>
       <div class="total-value">${money(total)}</div>
       <div class="value-line">Fixed assets <b>${money(fixed)}</b></div>
       <div class="value-line">Consumables <b>${money(supplies)}</b></div>
     </div>
     <div class="ring ${share===null?"empty-ring":""}" style="--share:${share||0}%" aria-hidden="true">
       <div>${share===null?glyph("chart-pie"):`<strong>${Math.round(share)}%</strong><small>Fixed assets</small>`}</div>
     </div>
     <img src="/workshop.png" class="workshop" alt="" width="1536" height="1024">
   </section>`;
}

function categoryChart(assets){
 const counts=new Map();
 for(const row of assets){
   const category=row.category||"Uncategorized";
   counts.set(category,(counts.get(category)||0)+1);
 }
 const categories=[...counts].sort((a,b)=>b[1]-a[1]);
 const bars=categories.map(([name,count])=>`
   <div class="category-row">
     <span>${esc(name)}</span><span class="track"><i style="width:${count/assets.length*100}%"></i></span>
     <strong>${count}</strong>
   </div>`).join("");
 return `<section class="panel categories">
     <div class="panel-head"><h3>Assets by category</h3><button class="jump" data-page="assets">View assets ${glyph("arrow-up-right")}</button></div>
     ${bars||`<div class="no-assets">${glyph("package")}<span>Register an asset to see its category here.</span></div>`}
   </section>`;
}

function stat(label,value,note,icon){return `<div class="stat-card"><div class="stat-top"><span>${label}</span><span class="stat-icon">${glyph(icon)}</span></div><div class="stat-value">${value}</div><div class="stat-note">${note}</div></div>`}
function renderDashboard(){
 const assets=state.data.assets||[],stock=state.data.stock||[],maintenance=state.data.maintenance||[],projects=state.data.projects||[];
 const low=stock.filter(x=>Number(x.quantity||0)<=Number(x.reorderLevel||0)).length;
 const open=maintenance.filter(x=>!["Completed","Cancelled"].includes(x.status)).length;
 const activity=(state.data.activity||[]).slice(0,7);
 return `${inventoryValue(assets,stock)}
 <div class="stats-grid">${stat("Registered assets",assets.length,"Individually tracked property","package")}${stat("Stock line items",stock.length,"Consumable inventory records","layers")}${stat("Low-stock alerts",low,low?"Items at or below reorder level":"No items below reorder level","triangle-alert")}${stat("Open maintenance",open,"Tasks requiring attention","wrench")}</div>
 <div class="dashboard-grid">${categoryChart(assets)}<section class="panel"><div class="panel-head"><h3>Quick actions</h3></div><div class="quick-grid"><button class="quick-link" data-new="assets">${glyph("package")}<b>Register an asset</b><small>Add a laptop, drone, tool or equipment</small></button><button class="quick-link" data-new="stock">${glyph("layers")}<b>Add stock item</b><small>Create a new SKU and opening quantity</small></button><button class="quick-link" data-new="maintenance">${glyph("wrench")}<b>Schedule maintenance</b><small>Create a service or inspection task</small></button><button class="quick-link" data-new="procurement">${glyph("shopping-cart")}<b>Record purchase</b><small>Register PO, vendor and invoice details</small></button></div></section>
 <section class="panel recent"><div class="panel-head"><h3>Recent activity</h3><button class="jump" data-page="activity">View log ${glyph("arrow-up-right")}</button></div><div class="activity-list">${activity.length?activity.map(a=>`<div class="activity-row"><i class="activity-bullet"></i><div><b>${esc(a.action)} · ${esc(a.entity)}${a.unconfirmed?" · Completion unconfirmed":""}</b><small>${esc(a.username)} · ${date(a.at)} ${esc(a.details||"")}</small></div></div>`).join(""):`<div class="empty">No activity recorded yet.</div>`}</div></section></div>`;
}
function renderTable(page){
 let rows=state.data[page]||[];
 const cfg=config[page];
 if(page==="assets" && pendingAsset){
   rows=pendingAsset.id ? rows.map(row=>row.id===pendingAsset.id?pendingAsset:row) : [pendingAsset,...rows];
 }
 const cols=page==="assets"?[["id","Asset ID"],["name","Asset"],["category","Category"],["serialNumber","Serial no."],["location","Location"],["condition","Condition"]]:
 page==="stock"?[["id","SKU ID"],["name","Item"],["sku","Part no."],["quantity","Available"],["unit","Unit"],["reorderLevel","Reorder at"],["location","Location"]]:
 page==="movements"?[["id","Movement ID"],["itemName","Item"],["type","Movement"],["quantity","Qty"],["beforeQuantity","Before"],["afterQuantity","After"],["reference","Reference"],["performedBy","By"],["createdAt","Date"]]:
 page==="locations"?[["id","Location ID"],["name","Location / bin"],["type","Type"],["parentId","Parent"],["capacity","Description"]]:
 page==="projects"?[["id","Project ID"],["name","Project"],["code","Code"],["owner","Owner"],["status","Status"],["startDate","Start date"]]:
 page==="procurement"?[["id","Record ID"],["poNumber","PO number"],["vendor","Vendor"],["description","Description"],["amount","Amount"],["paymentStatus","Payment"],["status","Status"]]:
 [["id","Task ID"],["title","Task"],["assetId","Asset ID"],["taskType","Type"],["priority","Priority"],["dueDate","Due date"],["assignedTo","Assigned to"],["status","Status"]];
 return `${pageHead(cfg.title,cfg.subtitle,`${page==="stock"?`<button class="secondary" data-page="movements">View movement ledger</button>`:""}<button class="primary" data-new="${page}">＋ Add ${page==="assets"?"asset":page==="stock"?"stock item":page==="locations"?"location":page==="projects"?"project":page==="procurement"?"purchase":page==="movements"?"movement":"task"}</button>`)}
 <section class="table-panel"><div class="table-toolbar"><input class="search" id="tableSearch" placeholder="Search ${cfg.title.toLowerCase()}…"><span class="muted">${rows.length} records</span></div><div class="table-wrap"><table><thead><tr>${cols.map(c=>`<th>${c[1]}</th>`).join("")}<th>Actions</th></tr></thead><tbody id="tableBody">${rows.length?rows.map(row=>`<tr data-row="${esc(row.id)}">${cols.map(c=>`<td>${c[0]==="condition"||c[0]==="status"||c[0]==="priority"?tag(row[c[0]]):c[0]==="amount"?money(row[c[0]]):c[0].toLowerCase().includes("date")?date(row[c[0]]):esc(row[c[0]]??"—")}</td>`).join("")}<td>${row===pendingAsset?'<span class="tag">Saving…</span>':page==="movements"?'<span class="tag">Ledger</span>':`<div class="row-actions"><button class="mini-btn" data-edit="${esc(row.id)}">Edit</button><button class="mini-btn" data-delete="${esc(row.id)}">Delete</button></div>`}</td></tr>`).join(""):`<tr><td colspan="${cols.length+1}"><div class="empty">No records yet. Use “Add” to create your first record.</div></td></tr>`}</tbody></table></div></section>`;
}
function renderMovements(){
 const rows=state.data.movements||[];
 const body=renderTable("movements");
 return body.replace(
   `<button class="primary" data-new="movements">＋ Add movement</button>`,
   `<button class="primary" data-new="movements">＋ Record movement</button>`
 );
}
function renderMaintenance(){
 const rows=state.data.maintenance||[];
 return `${pageHead("Maintenance","Plan recurring tasks, inspections, repairs and calibration.",`<button class="primary" data-new="maintenance">＋ Schedule task</button>`)}
 <div class="stats-grid">${stat("Total tasks",rows.length,"All maintenance records","wrench")}${stat("Open",rows.filter(x=>x.status==="Open").length,"Awaiting work","circle")}${stat("In progress",rows.filter(x=>x.status==="In progress").length,"Currently being worked on","clock")}${stat("Completed",rows.filter(x=>x.status==="Completed").length,"Closed tasks","circle-check")}</div>
 <section class="panel"><div class="panel-head"><h3>Maintenance schedule</h3><small>${rows.length} TASKS</small></div>${rows.length?rows.map(x=>`<div class="maintenance-card"><div style="display:flex;justify-content:space-between;gap:12px"><b>${esc(x.title)}</b>${tag(x.status)}</div><p>${esc(x.taskType)} · ${esc(x.assetId||"No asset linked")} · Due ${date(x.dueDate)}</p><div class="maintenance-meta">${tag(x.priority)}<span class="tag">Assigned: ${esc(x.assignedTo||"Unassigned")}</span><span class="tag">ID: ${esc(x.id)}</span></div><div class="row-actions" style="margin-top:12px"><button class="mini-btn" data-edit="${esc(x.id)}" data-edit-page="maintenance">Edit task</button><button class="mini-btn" data-delete="${esc(x.id)}" data-delete-page="maintenance">Delete</button></div></div>`).join(""):`<div class="empty">No maintenance tasks scheduled.</div>`}</section>`;
}
function auditValue(value){
 if(value===null || value==="")return "—";
 return esc(typeof value==="object"?JSON.stringify(value):String(value));
}
function renderActivity(){
 const rows=state.data.activity||[];
 const events=rows.map(entry=>{
   const fields=(entry.changes||[]).map(change=>
     `<li><b>${esc(change.field)}</b> ${auditValue(change.previous)} → ${auditValue(change.next)}</li>`
   ).join("");
   const status=entry.unconfirmed?" · Completion unconfirmed":"";
   return `<div class="activity-row"><i class="activity-bullet"></i><div>
     <b>${esc(entry.username)} · ${esc(entry.action)} · ${esc(entry.entity)}${status}</b>
     <small>${esc(entry.details)} · ${esc(new Date(entry.at).toLocaleString("en-IN"))}</small>
     ${fields?`<details data-event="${esc(entry.id)}"><summary>View changes</summary><ul>${fields}</ul></details>`:""}
   </div></div>`;
 }).join("");
 const older=state.data.activityNext?'<button class="secondary" id="olderActivity">Load older activity</button>':"";
 return `${pageHead("Audit activity","Read-only history of account and inventory changes.")}
   <section class="panel"><div class="activity-list">${events||'<div class="empty">No activity yet.</div>'}</div>${older}</section>`;
}

async function loadActivity(before=""){
 const data=state.data;
 try{
   const result=await api("activity"+(before?"?before="+encodeURIComponent(before):""));
   if(state.data!==data || state.page!=="activity")return;
   if(before!==data.activityNext)return;
   data.activity.push(...result.rows);
   data.activityNext=result.next;
   redrawPage();
 }catch(error){toast(error.message)}
}
function renderPage(){
 $("#pageTitle").textContent=titles[state.page]||"Overview";$("#pageCrumb").textContent=titles[state.page]||"Overview";
 const root=$("#pageContent");
 root.innerHTML=state.page==="dashboard"?renderDashboard():state.page==="activity"?renderActivity():state.page==="maintenance"?renderMaintenance():state.page==="movements"?renderMovements():renderTable(state.page);
}
function openDialog(page,id=null){
 if(pendingAsset){toast("Finishing the current asset save…");return}
 const cfg=config[page];if(!cfg)return;
 const row=id?(state.data[page]||[]).find(x=>x.id===id):{};
 state.editing={page,id};$("#dialogTitle").textContent=id?`Edit ${cfg.title.slice(0,-1)}`:`Add ${cfg.title.slice(0,-1)}`;$("#dialogEyebrow").textContent=id?`EDIT ${id}`:`NEW ${page.toUpperCase()}`;
 $("#dialogFields").innerHTML=cfg.fields.map(([key,label,type,required,options])=>{
   const value=row?.[key]??"";
   if (page==="movements" && key==="stockId") options=(state.data.stock||[]).map(item=>item.id);
   let control=type==="select"?`<select name="${key}" ${required?"required":""}><option value="">Select…</option>${(options||[]).map(o=>`<option ${value===o?"selected":""}>${esc(o)}</option>`).join("")}</select>`:type==="textarea"?`<textarea name="${key}" rows="3">${esc(value)}</textarea>`:`<input name="${key}" type="${type}" value="${esc(value)}" ${required?"required":""} ${type==="number"?'step="any"':''}>`;
   return `<label class="field ${type==="textarea"?"full-width":""}">${label}${control}</label>`;
 }).join("");
 $("#recordDialog").showModal();
}
async function saveRecord(e){
 e.preventDefault();
 const saveButton=$("#recordForm button[type=submit]");
 const user=state.user;
 const {page,id}=state.editing||{};
 if(!page || saveButton.disabled)return;
 saveButton.disabled=true;
 saveButton.textContent="Saving…";
 const form=new FormData($("#recordForm"));const body=Object.fromEntries(form.entries());
 for(const [k,v] of Object.entries(body)) if(v==="") body[k]="";
 for(const [k,v] of Object.entries(body)) if(["quantity","reorderLevel","unitCost","purchaseCost","purchaseDate","amount","cost"].includes(k)&&v!==""&&k!=="purchaseDate") body[k]=Number(v);
 try{
   if(page==="assets"){
     pendingAsset={...body,id:id||""};
     $("#recordDialog").close();
     go("assets");
   }
   const route=id?`${page}/${encodeURIComponent(id)}`:page==="movements"?"stock-movement":page;
   const result=await api(page==="assets"?route+"?includeActivity=1":route,{method:id?"PUT":"POST",body:JSON.stringify(body)});
   if(state.user!==user)return;
   state.editing=null;
   $("#recordDialog").close();
   if(page==="assets"){
     pendingAsset=null;
     const record=result.record??result;
     recentAssetChanges.set(record.id,{record,expires:Date.now()+60000});
     const rows=state.data.assets;
     const index=rows.findIndex(asset=>asset.id===record.id);
     if(index<0) rows.unshift(record);
     else rows[index]=record;
     if(result.activity) state.data.activity=[result.activity,...state.data.activity.filter(entry=>entry.id!==result.activity.id)];
     renderPage();
   }else{
     try {await loadData();renderPage()} catch {toast("Record saved. Refresh to see the latest data.");return}
   }
   toast(id?"Record updated":"Record created");
 }catch(err){
   if(pendingAsset){
     pendingAsset=null;
     renderPage();
     if(state.user)$("#recordDialog").showModal();
   }
   toast(err.message);
 } finally {saveButton.disabled=false;saveButton.textContent="Save record"}
}
async function deleteRecord(page,id){
 if(!confirm(`Delete ${id}? This action cannot be undone.`))return;
 try{await api(`${page}/${encodeURIComponent(id)}`,{method:"DELETE"});if(page==="assets")recentAssetChanges.set(id,{record:null,expires:Date.now()+60000});await loadData();renderPage();toast("Record deleted")}catch(e){toast(e.message)}
}
document.addEventListener("click",e=>{
 if(e.target.id==="olderActivity"){
   e.target.disabled=true;
   loadActivity(state.data.activityNext).finally(()=>{e.target.disabled=false});
   return;
 }
 const nav=e.target.closest("[data-page]");if(nav){go(nav.dataset.page);return}
 const add=e.target.closest("[data-new]");if(add){openDialog(add.dataset.new);return}
 const edit=e.target.closest("[data-edit]");if(edit){openDialog(edit.dataset.editPage||state.page,edit.dataset.edit);return}
 const del=e.target.closest("[data-delete]");if(del){deleteRecord(del.dataset.deletePage||state.page,del.dataset.delete);return}
});
$("#loginForm").addEventListener("submit",login);
$("#recordForm").addEventListener("submit",saveRecord);
$("#closeDialog").addEventListener("click",()=>$("#recordDialog").close());
$("#cancelDialog").addEventListener("click",()=>$("#recordDialog").close());
$("#logoutBtn").addEventListener("click",logout);
$("#refreshBtn").addEventListener("click",async()=>{
 const button=$("#refreshBtn");
 button.disabled=true;
 try{await refreshPage(true)}finally{button.disabled=false}
});
$("#menuBtn").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
document.addEventListener("input",e=>{
 if(e.target.id==="tableSearch"){const q=e.target.value.toLowerCase();document.querySelectorAll("#tableBody tr[data-row]").forEach(tr=>tr.hidden=!tr.textContent.toLowerCase().includes(q))}
});
(async()=>{try{const me=await api("me");setUser(me.user);await loadData();showApp()}catch{showLogin()}})();
