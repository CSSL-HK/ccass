// The Pages preview serves only the two public files used by the browser.
const {createServer} = require('node:http');
const {readFile} = require('node:fs/promises');
const {resolve} = require('node:path');
const pages = new Map([
  ['/','index.html'], ['/index.html','index.html'], ['/weekly.json','weekly.json']
]);
createServer(async (req,res) => {
  const path = req.url.split('?')[0];
  if (!['GET','HEAD'].includes(req.method) || !pages.has(path)) return res.writeHead(404).end();
  const name = pages.get(path);
  try {
    const data = await readFile(resolve(__dirname,'..',name));
    res.writeHead(200, {
      'Content-Type': (name.endsWith('html') ? 'text/html' : 'application/json')+'; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch { res.writeHead(500).end() }
}).listen(3000,'127.0.0.1',()=>console.log('CCASS preview at http://127.0.0.1:3000/'));
