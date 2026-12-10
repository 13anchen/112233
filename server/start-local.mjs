import crypto from 'node:crypto';
import {createStandaloneServer} from './standalone.mjs';

// Public hosting supplies its own persistent secret and canonical HTTPS origin.
const port=Number(process.env.PORT||8080),secret=process.env.LLM_SESSION_SECRET||crypto.randomBytes(32).toString('hex');
const server=createStandaloneServer({secret,publicOrigin:`http://127.0.0.1:${port}`,production:false,localFiles:true});
server.listen(port,'127.0.0.1',()=>console.log(`HydroLab DeepSeek independent preview: http://127.0.0.1:${port}\nNo ChatGPT account is required. Configure your own DeepSeek API key in Settings.\nThe local preview encrypts the session with a fresh key on every start.`));
const close=()=>server.close(()=>process.exit(0));process.on('SIGTERM',close);process.on('SIGINT',close);
