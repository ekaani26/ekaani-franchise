import {readFileSync,writeFileSync} from "node:fs";
const htmlPath=new URL("../index.html",import.meta.url);
let html=readFileSync(htmlPath,"utf8");
for (const [tag,id,file] of [["style","page-styles","styles.css"],["script","page-script","app.js"]]) {
  const body=readFileSync(new URL("../"+file,import.meta.url),"utf8").trimEnd();
  const re=new RegExp("<"+tag+' id="'+id+'">[\\s\\S]*?</'+tag+">");
  if(!re.test(html)) throw new Error("Missing inline block: "+id);
  html=html.replace(re,()=>"<"+tag+' id="'+id+'">\n'+body+"\n  </"+tag+">");
}
writeFileSync(htmlPath,html);
