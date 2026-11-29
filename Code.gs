const VERSION = '2025-09-03';
const CANDIDATE = '42734386b09480aab510ca760c30000e';
const BASIC = {company:'公司名稱',contactName:'填寫人姓名',contactTitle:'職稱',phone:'聯繫電話',email:'Email',date:'填寫日期',industryProduct:'產業及產品',foundedStaff:'成立年份／員工數',revenueOwnership:'營業額／股權結構',factory:'工廠所在地',markets:'出口市場／主要客戶',top3:'前三大客戶營收占比',certs:'現有認證／盤查經驗',customerReq:'客戶永續要求及期限',owner:'永續負責人／報告經驗',plans:'擴廠融資及接班計畫'};
const DIMS=['策略與治理','財務與營運','環境與碳管理','人才與社會責任','供應鏈與資訊揭露','組織制度與傳承'];
function config_(){return PropertiesService.getScriptProperties();}
function api_(method,path,body){
 const token=config_().getProperty('NOTION_TOKEN'); if(!token) throw Error('尚未設定 NOTION_TOKEN');
 const opts={method,headers:{Authorization:'Bearer '+token,'Notion-Version':VERSION},muteHttpExceptions:true};
 if(body!==undefined){opts.contentType='application/json';opts.payload=JSON.stringify(body);}
 const r=UrlFetchApp.fetch('https://api.notion.com/v1/'+path,opts); const status=r.getResponseCode();
 if(status<200||status>=300){console.error('Notion HTTP '+status+' '+path);throw Error('Notion API HTTP '+status+'，請管理員確認權限及欄位設定');}
 return JSON.parse(r.getContentText());
}
function source_(kind){
 const p=config_(); const id=p.getProperty(kind==='healthcheck'?'HEALTH_DATA_SOURCE_ID':'BOOKING_DATA_SOURCE_ID');
 if(id)return api_('get','data_sources/'+id);
 if(kind==='booking')throw Error('尚未設定預約資料庫');
 const db=api_('get','databases/'+(p.getProperty('HEALTH_DATABASE_ID')||CANDIDATE));
 if(!db.data_sources||db.data_sources.length!==1)throw Error('請指定 HEALTH_DATA_SOURCE_ID');
 return api_('get','data_sources/'+db.data_sources[0].id);
}
function inspectNotion(){const s=source_('healthcheck');console.log(JSON.stringify({id:s.id,properties:Object.fromEntries(Object.entries(s.properties).map(([k,v])=>[k,v.type]))},null,2));}
function doGet(){return HtmlService.createHtmlOutputFromFile('index').setTitle('亦麟國際');}
function doPost(e){try{const raw=e.postData.contents;if(raw.length>100000)throw Error('資料過長');const d=JSON.parse(raw);return json_(d.type==='healthcheck'?submitHealthCheck(d):d.type==='booking'?submitConsultation(d):{ok:false,error:'未知表單'});}catch(err){return json_({ok:false,error:'資料格式錯誤或服務暫時無法使用'});}}
function json_(v){return ContentService.createTextOutput(JSON.stringify(v)).setMimeType(ContentService.MimeType.JSON);}
function str_(v,max){if(v==null)return '';if(typeof v!=='string'||v.length>max)throw Error('欄位格式或長度不符');return v.trim();}
function required_(v){if(!v)throw Error('必填欄位未完成');}
function rich_(v){return Array.from(v.matchAll(/[\s\S]{1,900}/gu),m=>({type:'text',text:{content:m[0]}}));}
function qid_(i){return 'Q'+String(i+1).padStart(2,'0');}
function schema_(kind){const s={};if(kind==='healthcheck'){
 Object.values(BASIC).forEach(k=>s[k]='rich_text');s['填寫日期']='date';
 ['經營者一問','經營者二問','經營者三問','急迫風險','管理缺口初篩','永續發展階段'].forEach(k=>s[k]='rich_text');
 for(let i=0;i<30;i++){s[qid_(i)]='select';s[qid_(i)+' 佐證']='rich_text';}
 DIMS.forEach(k=>s[k+'分數']='number');['成熟度總分','有效填答題數','不清楚題數','不適用題數'].forEach(k=>s[k]='number');s['同意資料使用']='checkbox';
 }else{['公司名稱','姓名','聯繫電話','Email','行業類別','想諮詢的服務','想諮詢的內容','可諮詢時段'].forEach(k=>s[k]='rich_text');s['時段數']='number';}
 s['送出時間']='date';return s;}
// 管理員手動執行；只新增缺少的欄位，不覆蓋既有欄位。
function setupHealthCheck(){setup_('healthcheck');}
function setupBooking(){setup_('booking');}
function setup_(kind){const ds=source_(kind),schema=schema_(kind),add={};const title=Object.keys(ds.properties).find(k=>ds.properties[k].type==='title');
 Object.keys(schema).forEach(k=>{if(k==='公司名稱'&&title===k)return;if(ds.properties[k])return;const t=schema[k];add[k]={[t]:t==='select'?{options:['0','1','2','3','4','5','不適用','不清楚'].map(name=>({name}))}:{}};});
 if(Object.keys(add).length)api_('patch','data_sources/'+ds.id,{properties:add});console.log('新增欄位數 '+Object.keys(add).length);}
function save_(kind,company,values){const ds=source_(kind),p={},title=Object.keys(ds.properties).find(k=>ds.properties[k].type==='title');if(!title)throw Error('找不到標題欄位');p[title]={title:rich_(company)};
 Object.entries(values).forEach(([k,v])=>{if(k===title)return;const prop=ds.properties[k];if(!prop)throw Error('缺少欄位：'+k+'，請執行設定函式');if(v===null||v==='')return;const t=prop.type;
 if(t==='rich_text')p[k]={rich_text:rich_(String(v))};else if(t==='number'&&typeof v==='number')p[k]={number:v};else if(t==='select')p[k]={select:{name:String(v)}};else if(t==='date')p[k]={date:{start:String(v)}};else if(t==='checkbox'&&typeof v==='boolean')p[k]={checkbox:v};else if(t==='email'||t==='phone_number')p[k]={[t]:String(v)};else if(t==='formula'||t==='rollup')return;else throw Error('欄位類型不相容：'+k);});
 const page=api_('post','pages',{parent:{type:'data_source_id',data_source_id:ds.id},properties:p});return {ok:true,id:page.id};}
function submitHealthCheck(d){try{if(!d||d.consent!==true)throw Error('請先同意資料使用');const b=d.basic||{},v={};Object.entries(BASIC).forEach(([k,l])=>v[l]=str_(b[k],1500));['company','contactName','phone','industryProduct'].forEach(k=>required_(v[BASIC[k]]));if(!/^[\d\s\-+()#]{8,20}$/.test(v['聯繫電話']))throw Error('電話格式錯誤');if(v.Email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.Email))throw Error('Email 格式錯誤');if(v['填寫日期']&&!/^\d{4}-\d{2}-\d{2}$/.test(v['填寫日期']))throw Error('日期格式錯誤');
 ['一','二','三'].forEach((n,i)=>v['經營者'+n+'問']=str_((d.three||{})['q'+(i+1)],1500));v['急迫風險']=str_(d.urgent,1500);v['同意資料使用']=true;v['送出時間']=new Date().toISOString();const all=[],groups=DIMS.map(()=>[]),low=[];let na=0,unk=0;
 for(let i=0;i<30;i++){const q=qid_(i),a=(d.answers||{})[q]||{},s=a.s;if(!['0','1','2','3','4','5','NA','UNK'].includes(s))throw Error(q+' 尚未完成');v[q]=s==='NA'?'不適用':s==='UNK'?'不清楚':s;v[q+' 佐證']=str_(a.e,300);if(s==='NA')na++;else if(s==='UNK')unk++;else{all.push(+s);groups[Math.floor(i/5)].push(+s);if(+s<=1)low.push(q);}}
 const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;const total=avg(all);DIMS.forEach((k,i)=>v[k+'分數']=groups[i].length?Math.round(avg(groups[i])*200)/10:null);v['成熟度總分']=total===null?null:Math.round(total*200)/10;v['有效填答題數']=all.length;v['不清楚題數']=unk;v['不適用題數']=na;v['永續發展階段']=total===null?'待評估':['L1 認知啟動','L2 基礎建置','L3 制度整合','L4 績效管理','L5 策略深化'][Math.min(4,Math.floor(total))];v['管理缺口初篩']=low.join('、');return save_('healthcheck',v['公司名稱'],v);
 }catch(e){return {ok:false,error:e.message};}}
function submitConsultation(d){try{const map={company:'公司名稱',name:'姓名',phone:'聯繫電話',email:'Email',industry:'行業類別',service:'想諮詢的服務',message:'想諮詢的內容',slots:'可諮詢時段'},v={};Object.entries(map).forEach(([k,l])=>v[l]=str_(d[k],k==='slots'?4000:1000));['company','name','phone','industry','service','slots'].forEach(k=>required_(v[map[k]]));if(!/^[\d\s\-+()#]{8,20}$/.test(v['聯繫電話']))throw Error('電話格式錯誤');if(v.Email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.Email))throw Error('Email 格式錯誤');v['時段數']=v['可諮詢時段'].split('\n').length;if(v['時段數']>50)throw Error('時段過多');v['送出時間']=new Date().toISOString();return save_('booking',v['公司名稱'],v);}catch(e){return {ok:false,error:e.message};}}
