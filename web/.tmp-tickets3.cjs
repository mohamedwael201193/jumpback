const {Connection,PublicKey}=require('@solana/web3.js');
const PID=new PublicKey('9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa');
(async()=>{
  const c=new Connection('https://api.devnet.solana.com','confirmed');
  const accs=await c.getProgramAccounts(PID,{filters:[{dataSize:242}]});
  const rows=[];
  for(const a of accs){
    const d=a.account.data; if(d[0]!==10) continue;
    const u64=o=>Number(d.readBigUInt64LE(o));
    rows.push({pk:a.pubkey.toBase58(),id:u64(2),planned:u64(50),tpr:[0,1,2,3].map(i=>u64(58+8*i)),quote:u64(218),max:u64(226),created:u64(234)});
  }
  rows.sort((x,y)=>x.created-y.created);
  for(const r of rows) console.log(`ticket ${r.id} ${r.pk.slice(0,8)} planned ${r.planned/1e6} quote_paid ${r.quote/1e6} max ${r.max/1e6} tpr ${r.tpr.map(v=>(v/1e6).toFixed(4)).join(' / ')}`);
})();
