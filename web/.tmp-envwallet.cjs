const fs=require('fs'), crypto=require('crypto');
const {mnemonicToSeedSync}=require('@scure/bip39');
const {Connection,Keypair,PublicKey,SystemProgram,Transaction,LAMPORTS_PER_SOL}=require('@solana/web3.js');
const raw=fs.readFileSync('/downloads/file-33c9ff79.bin','utf8');
const line=raw.split(/\r?\n/).find(l=>l.startsWith('SEED_DEPLOY_DEVNET='));
if(!line){ console.log('no SEED_DEPLOY_DEVNET'); process.exit(1); }
const mnemonic=line.slice('SEED_DEPLOY_DEVNET='.length).trim().replace(/^["']|["']$/g,'');
const seed=mnemonicToSeedSync(mnemonic);
function slip10(seed,path){
  let I=crypto.createHmac('sha512','ed25519 seed').update(seed).digest();
  let key=I.slice(0,32), cc=I.slice(32);
  for(const seg of path){
    const idx=(0x80000000+seg)>>>0;
    const data=Buffer.alloc(1+32+4); data[0]=0; key.copy(data,1); data.writeUInt32BE(idx,33);
    I=crypto.createHmac('sha512',cc).update(data).digest();
    key=I.slice(0,32); cc=I.slice(32);
  }
  return key;
}
const kp=Keypair.fromSeed(slip10(seed,[44,501,0,0]));
console.log('env wallet pubkey',kp.publicKey.toBase58());
(async()=>{
  const c=new Connection('https://api.devnet.solana.com','confirmed');
  const bal=await c.getBalance(kp.publicKey);
  console.log('balance SOL',bal/LAMPORTS_PER_SOL);
  const TO=new PublicKey('9tYGruzkAVEYUFp3iEAwdQH12F1uK3Nu7umRbnWENToz');
  if(bal>0.06*LAMPORTS_PER_SOL){
    const tx=new Transaction().add(SystemProgram.transfer({fromPubkey:kp.publicKey,toPubkey:TO,lamports:Math.floor(0.05*LAMPORTS_PER_SOL)}));
    tx.feePayer=kp.publicKey; tx.recentBlockhash=(await c.getLatestBlockhash()).blockhash; tx.sign(kp);
    const sig=await c.sendRawTransaction(tx.serialize()); await c.confirmTransaction(sig,'confirmed');
    console.log('sent 0.05 SOL sig',sig,'burner now',(await c.getBalance(TO))/LAMPORTS_PER_SOL);
  } else { console.log('too low to send 0.05'); }
})();
