import fs from "node:fs"; import http from "node:http"; import { createRequire } from "node:module"; import path from "node:path";
import { launch } from "../dev/browser.mjs";
const app="../../app", out=process.argv[2];
const page=`
import * as THREE from "three/webgpu";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import * as models from "@/probe3d/models";
import { buildHeron } from "@/probe3d/heron";
import { buildAlbatross } from "@/probe3d/albatross";
import { buildCarillon } from "@/probe3d/carillon";
import { buildTidewater } from "@/probe3d/tidewater";
import * as vessels from "@/probe3d/vessels";
import { lookOf, Shipyard } from "@/probe3d/ships";
import { initCore } from "@/core";
import { sortieScene, VesselKind } from "@/core/sortie";
const send=(name,body)=>fetch("/put/"+name,{method:"POST",body});
window.start=async()=>{
  await initCore();
  const {materials:m}=models.buildMaterials(1024);
  const plain={}; const seen=new Map();
  for(const [n,x] of Object.entries(m)){ const p=new THREE.MeshStandardMaterial({name:n,side:x.side}); plain[n]=p; seen.set(x,p);
    for(const k of ["map","normalMap","roughnessMap","emissiveMap"]) if(x[k]) p.userData[k]=x[k].uuid; }
  const info={materials:{},looks:{}};
  const tex=new Map();
  for(const [n,x] of Object.entries(m)){
    const t=(k)=>{const t=x[k]; if(!t||!t.image?.data) return; if(!tex.has(t.source.uuid)) tex.set(t.source.uuid,t); return {id:t.source.uuid,rep:t.repeat.toArray()};};
    info.materials[n]={color:x.color.toArray(),rough:x.roughness,metal:x.metalness,em:x.emissive.toArray(),ei:x.emissiveIntensity,ns:x.normalScale?.x,map:t("map"),normal:t("normalMap"),orm:t("roughnessMap"),emap:t("emissiveMap"),op:x.opacity};
  }
  for(const [id,t] of tex){ const n=t.image.width; const c=new OffscreenCanvas(n,n); const d=new ImageData(new Uint8ClampedArray(t.image.data),n,n); for(let i=3;i<d.data.length;i+=4)d.data[i]=255; c.getContext("2d").putImageData(d,0,0); await send("tex-"+id+".png",await c.convertToBlob()); }
  const kestrel=lookOf(0),heron=lookOf(1),alb=lookOf(2);
  const yard=new Shipyard(m);
  const all={kestrel:models.buildShip(m,"Kestrel"),heron:buildHeron(m,"Heron"),albatross:buildAlbatross(m,"Albatross"),missile:models.buildMissile(m),
    carillon:(()=>{const c=buildCarillon(m);c.levels.forEach((l,i)=>l.name="LEVEL"+i);return c.group;})(),
    highwatch:models.buildStation(m).group, longshore:models.buildLongshore(m),
    tidewater:(()=>{const t=buildTidewater(m,sortieScene().yard);t.living.name="LIVING";t.fields.name="FIELDS";return t.group;})(),
    tanker:vessels.buildVessel(m,VesselKind.Tanker),pod:vessels.buildVessel(m,VesselKind.Pod),tug:vessels.buildVessel(m,VesselKind.Tug),
    wreck:(()=>{const g=new THREE.Group();yard.wreck(heron).forEach((p,i)=>{p.group.name="PART"+i;p.group.position.copy(p.middle);g.add(p.group);});return g;})()};
  for(const [n,l] of Object.entries({kestrel,heron,albatross:alb})) info.looks[n]={engines:l.engines.map(e=>e.at.toArray()),flame:l.flame,jets:l.jets.map(j=>[j.at.toArray(),j.blow.toArray()]),guns:l.guns.map(g=>[g.at.toArray(),g.out.toArray()]),tubes:l.tubes.map(g=>[g.at.toArray(),g.out.toArray()]),port:l.port};
  const log=[];
  for(const [n,g] of Object.entries(all)){
    const extra=new Set();
    g.traverse(o=>{ if(!o.isMesh) return; const a=Array.isArray(o.material)?o.material:[o.material];
      const r=a.map(x=>seen.get(x)??Object.entries(m).filter(([k,y])=>x.name===k)[0]?.[0]??x); 
      const c=r.map(x=>{ if(!x.isMaterial) return plain[x]; if(Object.values(plain).includes(x)) return x; extra.add(x.type+":"+x.name);
        const p=new THREE.MeshStandardMaterial({name:"X_"+(x.name||x.type)+"_"+x.id,color:x.color??0xffffff,side:x.side,transparent:x.transparent,opacity:x.opacity}); if(x.map?.image&&!(x.map.isDataTexture)) p.map=x.map; if(x.emissive){p.emissive=x.emissive.clone();} return p;});
      o.material=c.length===1?c[0]:c; 
      for(const k of Object.keys(o.geometry.attributes)) if(!["position","normal","uv"].includes(k)) {o.geometry=o.geometry.clone();o.geometry.deleteAttribute(k);} });
    g.updateMatrixWorld(true);
    try{ const b=await new GLTFExporter().parseAsync(g,{binary:true,onlyVisible:false}); await send(n+".glb",b); log.push(n+" "+(b.byteLength/1e6).toFixed(1)+"MB "+[...extra].join()); }catch(e){log.push(n+" FAIL "+e.stack.slice(0,300));}
  }
  await send("info.json",JSON.stringify(info)); return log;
};`;
const {build}=createRequire(path.join(app,"package.json"))("esbuild");
const {outputFiles}=await build({stdin:{contents:page,resolveDir:app,loader:"js"},bundle:true,write:false,format:"iife",target:"es2022",alias:{"@":path.join(app,"src")},logLevel:"error"});
fs.mkdirSync(out,{recursive:true});
const server=http.createServer((q,r)=>{
  if(q.url.startsWith("/put/")){const w=fs.createWriteStream(path.join(out,path.basename(q.url)));q.pipe(w);w.on("finish",()=>r.end("ok"));return;}
  const f=path.join(app,"public",q.url.split("?")[0]); if(q.url!=="/"&&q.url!=="/x.js"&&fs.existsSync(f)){ if(f.endsWith(".wasm"))r.setHeader("content-type","application/wasm"); return fs.createReadStream(f).pipe(r);}
  r.setHeader("content-type",q.url==="/x.js"?"text/javascript":"text/html"); r.end(q.url==="/x.js"?outputFiles[0].text:"<body><script src=/x.js></script>");
}).listen(0); await new Promise(d=>server.once("listening",d));
const b=await launch(); try{const t=await b.newPage();t.on("pageerror",e=>console.log("ERR",e.message));t.on("console",m=>m.type()==="error"&&console.log("C",m.text().slice(0,300)));await t.goto("http://localhost:"+server.address().port+"/");console.log((await t.evaluate(()=>window.start())).join("\n"));}finally{await b.close();server.close();}
