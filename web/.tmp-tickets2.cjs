const {Connection,PublicKey}=require('@solana/web3.js');
const PID=new PublicKey('9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa');
(async()=>{
  const c=new Connection('https://api.devnet.solana.com','confirmed');
  const accs=await c.getProgramAccounts(PID);
  const by={};
  for(const a of accs){ const k=`tag${a.account.data[0]} len${a.account.data.length}`; by[k]=(by[k]||0)+1; }
  console.log(JSON.stringify(by,null,0));
  for(const a of accs){ const d=a.account.data; if(d[0]===4){ console.log('TICKET',a.pubkey.toBase58(),'len',d.length); } }
})();
