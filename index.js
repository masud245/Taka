// Vercel + Firebase Realtime Database
// Env: BOT_TOKEN, FIREBASE_DB_URL, FIREBASE_SERVICE_ACCOUNT
const crypto=require('crypto');
const {BOT_TOKEN=''}=process.env, ADMIN_ID=8475808767;
let BOT_USERNAME='', db, token, exp=0;
const fresh=()=>({users:{},tasks:[],quizzes:[],subs:[],withdraws:[],set:{name:'Taka Zone',checkin:10,refer:20,min:200,notice:''},seq:1});
async function access(){
  if(Date.now()<exp)return token;
  const sa=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT), now=Date.now()/1000|0, b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const data=b({alg:'RS256',typ:'JWT'})+'.'+b({iss:sa.client_email,scope:'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600});
  const sig=crypto.sign('RSA-SHA256',Buffer.from(data),sa.private_key).toString('base64url');
  const j=await (await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:data+'.'+sig})})).json();
  if(!j.access_token)throw Error('Firebase সার্ভিস অ্যাকাউন্ট ঠিক নেই');
  exp=Date.now()+33e5;return token=j.access_token;
}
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
module.exports=async(req,res)=>{
  if(req.method!=='POST')return res.status(405).end();
  try{
    const raw=req.body, b=typeof raw==='string'||Buffer.isBuffer(raw)?JSON.parse(raw):raw;
    const a=auth(b.init);if(!a)return res.status(401).json({error:'Telegram বট থেকে অ্যাপটি খুলুন'});
    if(!BOT_USERNAME)BOT_USERNAME=(await (await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getMe`)).json()).result?.username||'';
    const url=process.env.FIREBASE_DB_URL.replace(/\/$/,'')+'/takazone.json', Authorization='Bearer '+await access();
    for(let i=0;i<8;i++){
      const g=await fetch(url,{headers:{Authorization,'X-Firebase-ETag':'true'}});
      if(!g.ok)throw Error('ডেটাবেস পড়া যায়নি ('+g.status+')');
      const saved=await g.json(), etag=g.headers.get('etag');db=saved?JSON.parse(saved):fresh();
      const id=a.tg.id;
      const u=db.users[id]||(db.users[id]={id,bal:0,earned:0,log:[],quiz:[],ref:db.users[a.ref]&&+a.ref!==id?+a.ref:null});
      u.name=txt(a.tg.first_name,40);u.username=a.tg.username||'';
      need(!u.banned,'আপনার অ্যাকাউন্ট বন্ধ করা হয়েছে');
      let out;
      if(Object.hasOwn(user,b.action))out=user[b.action](u,b);
      else if(Object.hasOwn(admin,b.action)){need(id===ADMIN_ID,'অনুমতি নেই');admin[b.action](b)}
      const result={...view(u),...out};
      const p=await fetch(url,{method:'PUT',headers:{Authorization,'if-match':etag},body:JSON.stringify(JSON.stringify(db))});
      if(p.ok)return res.status(200).json(result);
      if(p.status!==412)throw Error('ডেটা সেভ হয়নি ('+p.status+')');
    }
    throw Error('সার্ভার ব্যস্ত, আবার চেষ্টা করুন');
  }catch(e){res.status(400).json({error:e.message})}
};
