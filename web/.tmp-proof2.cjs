const fs=require('fs');
const {Connection,PublicKey}=require('@solana/web3.js');
const PID=new PublicKey('9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa');
const L=JSON.parse(fs.readFileSync('src/public/settled-ladder.json','utf8'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const c=new Connection('https://api.devnet.solana.com','confirmed');
  const out={ladderId:L.ladderId,endTs:L.endTs,rounds:[]};
  for(const r of L.rounds){
    const id=Buffer.alloc(8); id.writeBigUInt64LE(BigInt(r.roundId));
    const [pda]=PublicKey.findProgramAddressSync([Buffer.from('round'),id],PID);
    const sigs=(await c.getSignaturesForAddress(pda,{limit:20})).reverse();
    let printSig=null,prevPub=null,printLog=null,resolveSig=null,resolveLog=null;
    for(const s of sigs){
      if(s.err) continue;
      const tx=await c.getTransaction(s.signature,{maxSupportedTransactionVersion:0,commitment:'confirmed'});
      const logs=(tx&&tx.meta&&tx.meta.logMessages)||[];
      for(const l of logs){
        if(l.includes('print recorded')&&!printSig){ printSig=s.signature; printLog=l; const m=l.match(/prev_publish_time=(\d+)/); if(m) prevPub=Number(m[1]); }
        if(l.includes('resolved round=')&&!resolveSig){ resolveSig=s.signature; resolveLog=l; }
      }
      await sleep(120);
    }
    console.log(`round ${r.roundId} printSig=${printSig?'yes':'NO'} prevPub=${prevPub} resolveSig=${resolveSig?'yes':'NO'}`);
    if(printLog) console.log('   ',printLog);
    if(resolveLog) console.log('   ',resolveLog);
    out.rounds.push({...r,printSig,prevPub,resolveSig,printLog,resolveLog});
  }
  fs.writeFileSync('/tmp/proof-raw.json',JSON.stringify(out,null,1));
  console.log('wrote /tmp/proof-raw.json');
})();
