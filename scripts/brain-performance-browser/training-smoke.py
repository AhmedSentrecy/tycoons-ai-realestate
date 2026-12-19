"""Local owner training form and token-switch smoke. All requests intercepted; no model or DB."""
import os, tempfile, subprocess, shutil, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
chromium=os.environ.get("BRAIN_TEST_CHROMIUM") or shutil.which("chromium") or shutil.which("chromium-browser")
assert chromium
proposal="احترم الاختيار الحالي بدون تكرار"
unique="صياغة تجريبية مستقلة للمراجعة"
def rule(code,text):
    return dict(code=code,channel="whatsapp",section="fixture",text_ar=text,status="draft",stamp="synthetic")
a={"rules":[rule("similar."+str(i),proposal+" "+str(i)) for i in range(8)]+[rule("exact.fixture",proposal)],"lessons":[],"versions":[]}
b={"rules":[rule("new.token.fixture","قاعدة مختلفة للحساب التجريبي الثاني")],"lessons":[],"versions":[]}
with tempfile.TemporaryDirectory(prefix="brain-training-browser-") as tmp:
    out=Path(tmp)
    deps=root/"node_modules"/".bin"
    subprocess.run([str(deps/"esbuild"),"scripts/brain-performance-browser/demo.tsx","--bundle","--jsx=automatic",
        '--define:import.meta.env={"VITE_SUPABASE_URL":"https://fixture.invalid","VITE_SUPABASE_PUBLISHABLE_KEY":"synthetic"}',"--outfile="+str(out/"demo.js")],cwd=root,check=True,stdout=subprocess.DEVNULL)
    subprocess.run([str(deps/"tailwindcss"),"-i","src/index.css","-o",str(out/"demo.css")],cwd=root,check=True,stdout=subprocess.DEVNULL)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=chromium,headless=True,args=["--no-sandbox","--disable-gpu","--disable-background-networking","--no-proxy-server","--host-resolver-rules=MAP * ~NOTFOUND"])
        for width in [390,1280]:
            actions=[]; errors=[]; unexpected=[]
            def intercept(r):
                req=r.request; u=req.url
                if u=="https://fixture.invalid/demo.js":return r.fulfill(path=out/"demo.js",content_type="text/javascript")
                if u=="https://fixture.invalid/demo.css":return r.fulfill(path=out/"demo.css",content_type="text/css")
                if u=="https://fixture.invalid/":return r.fulfill(body='<html dir="rtl" lang="ar"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/demo.css"><main class="max-w-5xl mx-auto p-3" id="app"></main><script type="module" src="/demo.js"></script></html>',content_type="text/html")
                if u=="https://fixture.invalid/functions/v1/tycoons-admin" and req.method=="POST":
                    data=req.post_data_json;token=req.headers.get("x-admin-token");action=data["action"];actions.append((action,token))
                    if action=="brain_read":return r.fulfill(json=a if token=="fixture-owner-A" else b)
                    if action=="brain_propose":
                        assert token=="fixture-owner-A";assert data["proposal"]==unique;assert data["channel"]=="whatsapp"
                        return r.fulfill(json={"lesson_id":"fixture","added":True})
                    unexpected.append(action);r.abort();return
                if u.endswith("/favicon.ico"):return r.fulfill(status=204)
                unexpected.append("unexpected request");r.abort()
            page=browser.new_page(viewport={"width":width,"height":900},service_workers="block")
            page.route("**/*",intercept);page.on("pageerror",lambda err:errors.append(str(err)));page.set_default_timeout(5000)
            page.goto("https://fixture.invalid/")
            def click(name):page.get_by_role("button",name=name,exact=True).click()
            click("درس جديد")
            dialog=page.get_by_role("dialog")
            dialog.locator("textarea").first.fill("موقف تجريبي بدون بيانات شخصية")
            dialog.locator("textarea").last.fill(proposal)
            if "--baseline" in sys.argv:
                assert dialog.get_by_role("button",name="إضافة للمراجعة").is_enabled()
                assert dialog.get_by_text("exact.fixture",exact=False).count()==0
                assert dialog.get_by_text("نتيجة المحاكي المطابقة للنص والقناة").count()==0
                print(f"BASELINE {width}px exact duplicate missed by top-four list; no preview")
                page.close()
                continue
            dialog.get_by_text("لا توجد نتيجة محاكي مسجلة لنفس النص والقناة",exact=False).wait_for()
            dialog.get_by_text("النص مطابق لقاعدة موجودة",exact=False).wait_for()
            assert not dialog.get_by_role("button",name="إضافة للمراجعة").is_enabled()
            assert dialog.get_by_text("exact.fixture",exact=False).count()==1
            assert page.evaluate("document.documentElement.scrollWidth")<=width
            dialog.locator("textarea").last.fill(unique)
            dialog.get_by_text("لا توجد نتيجة محاكي مسجلة لنفس النص والقناة",exact=False).wait_for()
            assert dialog.get_by_text("النص مطابق لقاعدة موجودة",exact=False).count()==0
            assert dialog.get_by_role("button",name="إضافة للمراجعة").is_enabled()
            click("إضافة للمراجعة");dialog.wait_for(state="hidden")
            assert [x[0] for x in actions].count("brain_propose")==1
            click("درس جديد")
            dialog.locator("textarea").first.fill("SYNTHETIC_NOTE_NOT_SHARED")
            page.get_by_test_id("switch").evaluate("(el)=>el.click()")
            page.get_by_text("new.token.fixture",exact=False).wait_for()
            assert page.get_by_role("dialog").count()==0
            assert page.get_by_text("exact.fixture",exact=False).count()==0
            assert "SYNTHETIC_NOTE_NOT_SHARED" not in page.locator("body").inner_text()
            assert not errors and not unexpected
            print(f"PASS {width}px preview no evidence, duplicate blocked, mock proposal, modal isolated on token change")
            page.close()
        browser.close()
        if "--baseline" not in sys.argv:
            print("PASS 2 local browser layouts; only synthetic proposal request, no external data")
