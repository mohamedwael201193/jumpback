// Jumpback API — config. Devnet only. No secrets are ever logged.
const PROGRAM_ID = process.env.PROGRAM_ID || '9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa';
const PMAMM_PROGRAM_ID = 'GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y';
const MUSDC_MINT = '3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ';
const PYTH_FEED = '7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE';
const PYTH_OWNER = 'rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ';
const SOL_FEED_ID_HEX = 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d';
const SOLANA_RPC_URL = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
const SOLANA_NETWORK = process.env.SOLANA_NETWORK || 'devnet';
const DATABASE_URL = process.env.DATABASE_URL || '';
const PORT = Number(process.env.PORT || 3000);
module.exports = { PROGRAM_ID, PMAMM_PROGRAM_ID, MUSDC_MINT, PYTH_FEED, PYTH_OWNER, SOL_FEED_ID_HEX, SOLANA_RPC_URL, SOLANA_NETWORK, DATABASE_URL, PORT };
