const fs=require('fs');
const {Connection,Keypair,PublicKey,SystemProgram,Transaction,LAMPORTS_PER_SOL}=require('@solana/web3.js');
const kp=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('/downloads/file-c2600766.json','utf8'))));
const TO=new PublicKey('9tYGruzkAVEYUFp3iEAwdQH12F1uK3Nu7umRbnWENToz');
(async()=>{
  const c=new Connection('https://api.devnet.solana.com','confirmed');
  const bal=await c.getBalance(kp.publicKey);
  console.log('source SOL',bal/LAMPORTS_PER_SOL);
  const amt=0.03*LAMPORTS_PER_SOL;
  const tx=new Transaction().add(SystemProgram.transfer({fromPubkey:kp.publicKey,toPubkey:TO,lamports:Math.floor(amt)}));
  tx.feePayer=kp.publicKey; tx.recentBlockhash=(await c.getLatestBlockhash()).blockhash; tx.sign(kp);
  const sig=await c.sendRawTransaction(tx.serialize());
  await c.confirmTransaction(sig,'confirmed');
  console.log('sent 0.03 SOL sig',sig,'burner SOL now',(await c.getBalance(TO))/LAMPORTS_PER_SOL);
})();
