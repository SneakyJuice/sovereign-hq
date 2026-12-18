import {guard,slots} from '../chatbot/calendar.js';
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET') return res.status(405).json({ok:false});
  const env=process.env;
  if(req.headers['sec-fetch-site'] && req.headers['sec-fetch-site']!=='same-origin')return res.status(403).json({ok:false});
  try{
    if(!await guard(env,req.headers['x-vercel-forwarded-for'],'slots'))return res.status(429).json({ok:false});
    return res.status(200).json({slots:await slots(env)});
  }catch{return res.status(503).json({ok:false})}
}
