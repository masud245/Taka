// চালাতে: BOT_TOKEN=xxx BOT_USERNAME=yourbot node server.js
const http=require('http'),fs=require('fs'),crypto=require('crypto');
const {BOT_TOKEN='',PORT=3000}=process.env;
let BOT_USERNAME=(process.env.BOT_USERNAME||'').replace('@','');
if(!BOT_USERNAME&&BOT_TOKEN)fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getMe`).then(r=>r.json()).then(j=>BOT_USERNAME=j.result?.username||'').catch(()=>console.log('বটের ইউজারনেম আনা যায়নি'));
const ADMIN_ID=8475808767, FILE=__dirname+'/db.json';
let db={users:{},tasks:[],quizzes:[],subs:[],withdraws:[],set:{name:'Earn Zone',checkin:10,refer:20,min:200,notice:''},seq:1};
if(fs.existsSync(FILE))db=JSON.parse(fs.readFileSync(FILE));
const save=()=>{fs.writeFileSync(FILE+'.tmp',JSON.stringify(db));fs.renameSync(FILE+'.tmp',FILE)};
const H=(k,d)=>crypto.createHmac('sha256',k).update(d);
function auth(init){
  const p=new URLSearchParams(init),hash=p.get('hash');p.delete('hash');
  const check=[...p].map(([k,v])=>k+'='+v).sort().join('\n');
  if(!BOT_TOKEN||H(H('WebAppData',BOT_TOKEN).digest(),check).digest('hex')!==hash||Date.now()/1000-p.get('auth_date')>86400)return;
  return {tg:JSON.parse(p.get('user')),ref:p.get('start_param')};
}
const txt=(s,n=200)=>String(s||'').trim().slice(0,n), num=v=>Math.max(0,Math.min(1e6,+v||0));
const day=()=>new Date(Date.now()+216e5).toISOString().slice(0,10);
function pay(u,a,t){u.bal+=a;if(a>0)u.earned+=a;u.log.unshift({t,a,d:day()});u.log.length=Math.min(u.log.length,30)}
function need(c,m){if(!c)throw Error(m)}
const user={
  checkin(u){need(u.last!==day(),'আজকেরটা নেওয়া হয়েছে');u.last=day();pay(u,db.set.checkin,'ডেইলি চেক-ইন')},
  submit(u,b){const t=db.tasks.find(x=>x.id===b.id);need(t,'টাস্ক নেই');need(txt(b.proof),'প্রমাণ লিখুন');
    need(!db.subs.some(s=>s.uid===u.id&&s.task===t.id&&s.status!=='rejected'),'আগেই জমা দিয়েছেন');
    db.subs.push({id:db.seq++,uid:u.id,task:t.id,title:t.title,reward:t.reward,proof:txt(b.proof,500),status:'pending'})},
  answer(u,b){const q=db.quizzes.find(x=>x.id===b.id);need(q&&!u.quiz.includes(q.id),'আর খেলা যাবে না');u.quiz.push(q.id);
    const ok=+b.choice===q.correct;if(ok)pay(u,q.reward,'কুইজ');return {msg:ok?'সঠিক উত্তর! 🎉':'ভুল উত্তর'}},
  withdraw(u,b){const a=num(b.amount);need(a>=db.set.min&&a<=u.bal,'পরিমাণ ঠিক নেই');need(/^01\d{9}$/.test(b.number),'সঠিক নম্বর দিন');
    pay(u,-a,'উইথড্র অনুরোধ');db.withdraws.push({id:db.seq++,uid:u.id,amount:a,method:b.method==='Nagad'?'Nagad':'bKash',number:b.number,status:'pending'})}
};
const admin={
  settings(b){const s=db.set;s.name=txt(b.name,30)||s.name;s.notice=txt(b.notice);for(const k of['checkin','refer','min'])s[k]=num(b[k])},
  addTask(b){need(txt(b.title)&&/^https:\/\//.test(b.url),'নাম ও https লিংক দিন');db.tasks.push({id:db.seq++,title:txt(b.title,80),url:txt(b.url,300),reward:num(b.reward)})},
  addQuiz(b){const o=(b.options||[]).map(x=>txt(x,80)).filter(Boolean),c=+b.correct-1;need(txt(b.q)&&o[c],'প্রশ্ন, অপশন ও সঠিক নম্বর দিন');db.quizzes.push({id:db.seq++,q:txt(b.q),options:o,correct:c,reward:num(b.reward)})},
  del(b){const k=b.type==='quiz'?'quizzes':'tasks';db[k]=db[k].filter(x=>x.id!==b.id)},
  review(b){const list=b.type==='sub'?db.subs:db.withdraws,x=list.find(i=>i.id===b.id);need(x&&x.status==='pending','আগেই দেখা হয়েছে');
    x.status=b.ok?'approved':'rejected';const u=db.users[x.uid];
    if(b.type==='sub'&&b.ok){pay(u,x.reward,x.title);const r=db.users[u.ref];if(r&&!u.verified){u.verified=true;pay(r,db.set.refer,'রেফার বোনাস')}}
    if(b.type==='withdraw'&&!b.ok){u.bal+=x.amount;u.log.unshift({t:'উইথড্র ফেরত',a:x.amount,d:day()})}},
  ban(b){const u=db.users[b.uid];need(u&&u.id!==ADMIN_ID,'ইউজার নেই');u.banned=!u.banned}
};
function view(u){
  const mine=x=>x.uid===u.id, all=Object.values(db.users), isAdmin=u.id===ADMIN_ID;
  return {me:u,isAdmin,set:db.set,today:day(),bot:BOT_USERNAME,
    tasks:db.tasks.map(t=>({...t,status:db.subs.filter(s=>mine(s)&&s.task===t.id).pop()?.status})),
    quizzes:db.quizzes.map(({correct,...q})=>({...q,done:u.quiz.includes(q.id)})),
    withdraws:db.withdraws.filter(mine),refs:all.filter(x=>x.ref===u.id).map(x=>({name:x.name,verified:x.verified})),
    admin:isAdmin?{users:all.map(({id,name,username,bal,banned})=>({id,name,username,bal,banned})),subs:db.subs.filter(s=>s.status==='pending'),withdraws:db.withdraws.filter(s=>s.status==='pending')}:null};
}
http.createServer((req,res)=>{
  if(req.method!=='POST'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(fs.readFileSync(__dirname+'/index.html'))}
  let raw='';req.on('data',c=>{raw+=c;if(raw.length>2e4)req.destroy()});
  req.on('end',()=>{
    const send=(c,o)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
    try{
      const b=JSON.parse(raw),a=auth(b.init);if(!a)return send(401,{error:'Telegram বট থেকে অ্যাপটি খুলুন'});
      const id=a.tg.id;
      const u=db.users[id]||(db.users[id]={id,bal:0,earned:0,log:[],quiz:[],ref:db.users[a.ref]&&+a.ref!==id?+a.ref:null});
      u.name=txt(a.tg.first_name,40);u.username=a.tg.username||'';
      need(!u.banned,'আপনার অ্যাকাউন্ট বন্ধ করা হয়েছে');
      let out;
      if(Object.hasOwn(user,b.action))out=user[b.action](u,b);
      else if(Object.hasOwn(admin,b.action)){need(id===ADMIN_ID,'অনুমতি নেই');admin[b.action](b)}
      save();send(200,{...view(u),...out});
    }catch(e){send(400,{error:e.message})}
  });
}).listen(PORT,()=>console.log('http://localhost:'+PORT));
