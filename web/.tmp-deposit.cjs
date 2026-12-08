const fs=require('fs');
const {Connection,Keypair,PublicKey,Transaction,TransactionInstruction,SystemProgram,ComputeBudgetProgram}=require('@solana/web3.js');
const {getAssociatedTokenAddressSync,TOKEN_PROGRAM_ID}=require('@solana/spl-token');
const RPC='https://api.devnet.solana.com';
const PMAMM=new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y');
const MINT=new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ');
const DISC=Buffer.from([245,99,59,25,151,71,233,249]);
const AMOUNT=BigInt(process.env.AMOUNT||'200000000');
const seeds=['lp'];
const ladder=JSON.parse(fs.readFileSync('src/public/friday-ladder.json','utf8'));
const kp=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('/downloads/file-c2600766.json','utf8'))));
const enc=new TextEncoder();
(async()=>{
  const c=new Connection(RPC,'confirmed');
  const userAta=getAssociatedTokenAddressSync(MINT,kp.publicKey);
  console.log('payer',kp.publicKey.toBase58(),'ata',userAta.toBase58());
  const bal=await c.getTokenAccountBalance(userAta);
  console.log('mUSDC balance',bal.value.uiAmountString);
  for(const r of ladder.rungs){
    const market=new PublicKey(r.market);
    const vault=PublicKey.findProgramAddressSync([enc.encode('vault'),market.toBuffer()],PMAMM)[0];
    let done=false;
    for(const s of seeds){
      const lp=PublicKey.findProgramAddressSync([enc.encode(s),market.toBuffer(),kp.publicKey.toBuffer()],PMAMM)[0];
      const data=Buffer.alloc(8+8); DISC.copy(data,0); data.writeBigUInt64LE(AMOUNT,8);
      const ix=new TransactionInstruction({programId:PMAMM,data,keys:[
        {pubkey:kp.publicKey,isSigner:true,isWritable:true},
        {pubkey:market,isSigner:false,isWritable:true},
        {pubkey:MINT,isSigner:false,isWritable:false},
        {pubkey:vault,isSigner:false,isWritable:true},
        {pubkey:userAta,isSigner:false,isWritable:true},
        {pubkey:lp,isSigner:false,isWritable:true},
        {pubkey:SystemProgram.programId,isSigner:false,isWritable:false},
        {pubkey:TOKEN_PROGRAM_ID,isSigner:false,isWritable:false},
      ]});
      const tx=new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({units:1400000})).add(ix); tx.feePayer=kp.publicKey;
      tx.recentBlockhash=(await c.getLatestBlockhash()).blockhash;
      tx.sign(kp);
      try{
        const sim=await c.simulateTransaction(tx);
        if(sim.value.err){ console.log(`rung${r.rung} seed=${s} sim err`,JSON.stringify(sim.value.err)); console.log((sim.value.logs||[]).slice(-25).join('\n')); continue; }
        const sig=await c.sendRawTransaction(tx.serialize(),{skipPreflight:true});
        const conf=await c.confirmTransaction(sig,'confirmed');
        console.log(`rung${r.rung} DEPOSITED seed=${s} sig=${sig} err=${conf.value.err||'none'}`);
        done=true; break;
      }catch(e){ console.log(`rung${r.rung} seed=${s} failed`, String(e).slice(0,160)); }
    }
    if(!done) console.log(`rung${r.rung} NOT DEPOSITED`);
  }
})();
