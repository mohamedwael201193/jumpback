const fs=require('fs');
const {Connection,PublicKey}=require('@solana/web3.js');
const PID=new PublicKey('9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa');
const L=JSON.parse(fs.readFileSync('src/public/settled-ladder.json','utf8'));
(async()=>{
  const c=new Connection('https://api.devnet.solana.com','confirmed');
  for(const r of L.rounds){
    const id=Buffer.alloc(8); id.writeBigUInt64LE(BigInt(r.roundId));
    const [pda]=PublicKey.findProgramAddressSync([Buffer.from('round'),id],PID);
    const sigs=await c.getSignaturesForAddress(pda,{limit:20});
    console.log(`round ${r.roundId} pda ${pda.toBase58()} sigs ${sigs.length}`);
    for(const s of sigs.reverse()) console.log('   ',s.signature,s.slot,s.err?'ERR':'ok');
  }
})();
