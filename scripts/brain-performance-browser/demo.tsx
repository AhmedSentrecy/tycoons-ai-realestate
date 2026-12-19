import { useState } from "react";
import { createRoot } from "react-dom/client";
import BrainTab from "../../src/components/admin/BrainTab";
import { AdminContext } from "../../src/components/admin/AdminContext";
function Demo(){
 const [token,setToken]=useState("fixture-owner-A");
 const isOwner=!location.search.includes("editor");
 const user={id:"fixture",username:"fixture",display_name:"Fixture",role:isOwner?"owner" as const:"editor" as const};
 return <><button data-testid="switch" onClick={()=>setToken("fixture-owner-B")}>fixture switch</button>
 <AdminContext.Provider value={{token,user,isOwner,notify:()=>{},handleError:()=>{},refreshPending:()=>{}}}><BrainTab/></AdminContext.Provider></>;
}
createRoot(document.getElementById("app")!).render(<Demo/>);
