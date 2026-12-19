globalThis.fetch = async () => { throw new Error("Unmocked fetch disabled for offline verification"); };
for (const mod of ["node:http","node:https"]) {
  const http=require(mod); http.request=()=>{throw Error("Unmocked HTTP disabled")};http.get=http.request;
}
