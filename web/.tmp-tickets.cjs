const {Connection,PublicKey}=require('@solana/web3.js');
const PID=new PublicKey('9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa');
(async()=>{
  const c=new Connection('https://api.devnet.solana.com','confirmed');
  const accs=await c.getProgramAccounts(PID,{filters:[{dataSize:242}]});
  console.log('accounts',accs.length);
  for(const a of accs){
    const d=a.account.data;
    if(d[0]!==4) continue;
    const u64=o=>Number(d.readBigUInt64LE(o));
    const tpr=[0,1,2,3].map(i=>u64(59+8*i));
    const owner=a.account.data.slice(11,43);
    console.log(a.pubkey.toBase58(),'planned',u64(51),'tokens_per_rung',tpr,'quote_paid',u64(219),'max_cost',u64(227),'created',u64(235));
  }
})();
