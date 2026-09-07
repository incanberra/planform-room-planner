"use client";
import { useState } from "react";

export type CataloguePiece = { id:string; label:string; category:string; width:number; depth:number; color:string; source?:string; dimensionBasis?:string };
type Entry = { id:string; label:string; room:"Dining"|"Living room"|"Office"; width:number; depth:number; source?:string };
export const CATALOGUE: Entry[] = [
  {id:"dining-small",label:"Compact dining table",room:"Dining",width:1200,depth:800},
  {id:"dining-six",label:"Six-person dining table",room:"Dining",width:1800,depth:900},
  {id:"dining-eight",label:"Eight-person dining table",room:"Dining",width:2400,depth:1000},
  {id:"dining-chair",label:"Dining chair",room:"Dining",width:500,depth:550},
  {id:"dining-bench",label:"Dining bench",room:"Dining",width:1600,depth:400},
  {id:"dining-buffet",label:"Buffet cabinet",room:"Dining",width:1600,depth:450},
  {id:"lisabo",label:"IKEA LISABO dining table",room:"Dining",width:1400,depth:780,source:"https://www.ikea.com/au/en/p/lisabo-table-ash-veneer-80365717/"},
  {id:"loveseat",label:"Two-seat sofa",room:"Living room",width:1700,depth:900},
  {id:"sofa-large",label:"Large sofa",room:"Living room",width:2600,depth:1000},
  {id:"accent-chair",label:"Accent chair",room:"Living room",width:800,depth:850},
  {id:"ottoman",label:"Ottoman",room:"Living room",width:800,depth:600},
  {id:"tv-unit",label:"TV unit",room:"Living room",width:1800,depth:400},
  {id:"side-table",label:"Square side table",room:"Living room",width:500,depth:500},
  {id:"lack",label:"IKEA LACK coffee table",room:"Living room",width:900,depth:550,source:"https://www.ikea.com/au/en/p/lack-coffee-table-white-70449906/"},
  {id:"desk-compact",label:"Compact desk",room:"Office",width:1000,depth:600},
  {id:"desk-large",label:"Large desk",room:"Office",width:1600,depth:800},
  {id:"office-chair",label:"Office chair (base footprint)",room:"Office",width:700,depth:700},
  {id:"filing",label:"Filing cabinet",room:"Office",width:450,depth:600},
  {id:"meeting",label:"Meeting table",room:"Office",width:2000,depth:1000},
  {id:"lagkapten",label:"IKEA LAGKAPTEN / ALEX desk",room:"Office",width:1400,depth:600,source:"https://www.ikea.com/au/en/p/lagkapten-alex-desk-white-s79431983/"},
  {id:"billy",label:"IKEA BILLY bookcase",room:"Office",width:800,depth:280,source:"https://www.ikea.com/au/en/p/billy-bookcase-oak-effect-40616553/"},
];

export default function FurnitureCatalogue({collection,onAdd}:{collection:CataloguePiece[];onAdd:(piece:CataloguePiece)=>void}) {
  const [open,setOpen] = useState(false);
  const [room,setRoom] = useState("Dining");
  const [query,setQuery] = useState("");
  const [chosen,setChosen] = useState<Entry|null>(null);
  const [width,setWidth] = useState("");
  const [depth,setDepth] = useState("");
  const [label,setLabel] = useState("");
  const [status,setStatus] = useState("");
  const results = CATALOGUE.filter(e => e.room === room && e.label.toLowerCase().includes(query.trim().toLowerCase()));
  const valid = Number(width)>=50 && Number(width)<=10000 && Number(depth)>=50 && Number(depth)<=10000 && label.trim().length>0;
  const alreadyAdded = chosen && collection.some(e => e.id === `catalogue-${chosen.id}-${width}-${depth}-${label.trim()}`);
  return <section className="catalogue">
    <button className="button wide" aria-expanded={open} aria-controls="furniture-catalogue" onClick={()=>setOpen(!open)}>{open ? "Close catalogue" : "Browse furniture catalogue"}</button>
    {open && <div id="furniture-catalogue">
      <h3>Furniture catalogue</h3>
      <p>Choose a piece, adjust its footprint, then save it to your collection. Clearance space is added separately on the plan.</p>
      <label className="full-field">Room<select value={room} onChange={e=>{setRoom(e.target.value);setChosen(null);setStatus("");}}>{["Dining","Living room","Office"].map(r=><option key={r}>{r}</option>)}</select></label>
      <label className="full-field">Search this room<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Table, chair, desk…" /></label>
      <p>{results.length} pieces</p>
      <div className="catalogue-results">{results.map(e=><button key={e.id} className={chosen?.id===e.id ? "chosen" : ""} aria-pressed={chosen?.id===e.id} onClick={()=>{setChosen(e);setWidth(String(e.width));setDepth(String(e.depth));setLabel(e.label);setStatus("");}}>
        <strong>{e.label}</strong><span>{e.width.toLocaleString()} × {e.depth.toLocaleString()} mm</span><small>{e.source ? "Product dimensions · IKEA Australia" : "Typical planning estimate"}</small>
      </button>)}</div>
      {!results.length && <p>No matches. Try another name or room.</p>}
      {chosen && <form className="catalogue-detail" onSubmit={e=>{
        e.preventDefault(); if (!valid || alreadyAdded) return;
        const changed = Number(width)!==chosen.width || Number(depth)!==chosen.depth;
        onAdd({id:`catalogue-${chosen.id}-${width}-${depth}-${label.trim()}`,label:label.trim(),category:chosen.room,width:Number(width),depth:Number(depth),
          color:chosen.room==="Dining"?"#8caf99":chosen.room==="Office"?"#7f9eb8":"#c77d5f",
          source:chosen.source,dimensionBasis:changed?"Custom dimensions":chosen.source?"Product dimensions":"Planning estimate"});
        setStatus("Saved to your collection. Use Add there to place it on the plan.");
      }}>
        <h4>Customise before saving</h4>
        <p>{chosen.source ? <a href={chosen.source} target="_blank" rel="noreferrer">View product dimensions at IKEA Australia ↗</a> : "Approximate starting dimensions, not a product specification. Adjust to match your furniture."}</p>
        <label className="full-field">Name<input required maxLength={80} value={label} onChange={e=>setLabel(e.target.value)} /></label>
        <div className="field-row">
          <label className="full-field">Width (mm)<input required type="number" min="50" max="10000" value={width} onChange={e=>setWidth(e.target.value)} /></label>
          <label className="full-field">Depth (mm)<input required type="number" min="50" max="10000" value={depth} onChange={e=>setDepth(e.target.value)} /></label>
        </div>
        <button className="button primary wide" disabled={!valid || Boolean(alreadyAdded)}>{alreadyAdded?"Already in collection":"Save to my collection"}</button>
      </form>}
      <p role="status">{status}</p>
    </div>}
  </section>;
}
