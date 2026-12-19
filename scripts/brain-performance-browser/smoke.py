"""Local browser smoke: real React tab, synthetic endpoints only. Chromium and build deps must already be installed."""
from pathlib import Path
import os, subprocess, tempfile, shutil
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[2]
chromium=os.environ.get("BRAIN_TEST_CHROMIUM") or shutil.which("chromium") or shutil.which("chromium-browser")
assert chromium, "Local Chromium required"
days=[f"2026-12-{n}" for n in range(19,12,-1)]
sources=["crm","mcp","webmcp","orb","usage"]
def report(n):
    return {
        "checked":"2026-12-19T00:05:00+02:00","days":days,"current_day_partial":True,"not_measured":["developer_source_freshness","channel_snapshot_age"],
        "inventory":{"status":"ok","n":n,"missing":1,"future":0,"within_24h":n-2,"within_7d":0,"older":1,
            "newest_record":"2026-12-18T21:00:00Z"},
        "sources":[{"src":src,"status":"unavailable" if src=="orb" else "ok","rows":[] if src=="orb" else
            [{"day":day,"n":n if day==days[0] else 0,"failed":None if src=="usage" else 0,
              "sample":0 if src in ["crm","usage"] else None,"p50":None,"p90":None,"cost":None,
              "last_seen":None} for day in days]} for src in sources]}
with tempfile.TemporaryDirectory(prefix="brain-performance-browser-") as tmp:
    out=Path(tmp)
    deps=root/"node_modules"/".bin"
    subprocess.run([str(deps/"esbuild"),"scripts/brain-performance-browser/demo.tsx","--bundle","--jsx=automatic",
        '--define:import.meta.env={"VITE_SUPABASE_URL":"https://fixture.invalid","VITE_SUPABASE_PUBLISHABLE_KEY":"synthetic"}',
        "--outfile="+str(out/"demo.js")],cwd=root,check=True,stdout=subprocess.DEVNULL)
    subprocess.run([str(deps/"tailwindcss"),"-i","src/index.css","-o",str(out/"demo.css")],cwd=root,check=True,stdout=subprocess.DEVNULL)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=chromium,headless=True,args=[
            "--no-sandbox","--disable-gpu","--disable-background-networking","--no-proxy-server",
            "--host-resolver-rules=MAP * ~NOTFOUND"])
        cases=0
        for width in [390,1280]:
            actions=[]; unexpected=[]; held=[]; errors=[]
            # Each owner has two valid reads, malformed and stale-delayed reads.
            n=[0]
            def intercept(r):
                req=r.request; u=req.url
                if u=="https://fixture.invalid/demo.js":return r.fulfill(path=out/"demo.js",content_type="text/javascript")
                if u=="https://fixture.invalid/demo.css":return r.fulfill(path=out/"demo.css",content_type="text/css")
                if u in ["https://fixture.invalid/","https://fixture.invalid/?editor"]:
                    return r.fulfill(body='<html dir="rtl" lang="ar"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/demo.css"><main class="max-w-5xl mx-auto p-3" id="app"></main><script type="module" src="/demo.js"></script></html>',content_type="text/html")
                if u=="https://fixture.invalid/functions/v1/tycoons-admin" and req.method=="POST":
                    action=req.post_data_json["action"]; token=req.headers.get("x-admin-token"); actions.append((action,token))
                    if action=="brain_read":return r.fulfill(status=503,json={"error":"fixture_unavailable"})
                    assert action=="brain_performance"
                    n[0]+=1
                    if n[0]==1:return r.fulfill(json=report(11))
                    if n[0]==2:return r.fulfill(json={"checked":"malformed"})
                    if n[0]==3:
                        old=report(22);del old["inventory"]
                        return r.fulfill(json=old)
                    if n[0]==4:held.append(r);return
                    if n[0]==5:return r.fulfill(json=report(33))
                    raise AssertionError("Unexpected refresh")
                if u.endswith("/favicon.ico"):return r.fulfill(status=204)
                unexpected.append("Unexpected intercepted request");r.abort()
            page=browser.new_page(viewport={"width":width,"height":900},service_workers="block")
            page.route("**/*",intercept);page.on("pageerror",lambda err:errors.append(str(err)))
            page.set_default_timeout(5000)
            page.goto("https://fixture.invalid/")
            def click(name):page.get_by_role("button",name=name,exact=True).click()
            page.get_by_text("تعذر تحميل العقل",exact=False).wait_for();click("الأداء")
            page.get_by_text("أداء القنوات",exact=False).wait_for()
            page.get_by_text("القياس غير متاح. مش صفر.",exact=True).wait_for()
            page.get_by_text("عمر سجلات المخزون المتاحة").wait_for()
            page.get_by_text("تاريخ مستقبلي").wait_for();cases+=1
            assert page.locator("table").count()==4;assert page.locator("tbody tr").count()==28
            assert page.evaluate("document.documentElement.scrollWidth")<=width
            # At narrow width, the table scrolls within its own container.
            if width==390:assert page.locator(".overflow-x-auto").first.evaluate("(el)=>el.scrollWidth>el.clientWidth")
            cases+=3
            click("تحديث القياس")
            page.get_by_role("alert").wait_for()
            assert page.locator("table").count()==0;cases+=1
            click("تحديث القياس");page.get_by_text("أداء القنوات",exact=False).wait_for()
            assert page.locator("tbody tr").first.inner_text().count("٢٢")>=1;cases+=1
            page.get_by_text("تاريخ سجلات المخزون غير متاح. مش صفر.").wait_for();cases+=1
            click("تحديث القياس")
            page.get_by_text("جاري قراءة المؤشرات",exact=False).wait_for()
            # Hold the old token's network response, change token, and release old response after new render.
            for _ in range(30):
                if held:break
                page.wait_for_timeout(30)
            assert len(held)==1
            page.get_by_test_id("switch").click()
            page.get_by_text("أداء القنوات",exact=False).wait_for()
            assert page.locator("tbody tr").first.inner_text().count("٣٣")>=1
            held[0].fulfill(json=report(99))
            page.wait_for_timeout(150)
            assert page.locator("tbody tr").first.inner_text().count("٣٣")>=1
            assert "٩٩" not in page.locator("tbody tr").first.inner_text();cases+=2
            click("القواعد");page.get_by_text("تعذر تحميل العقل",exact=False).wait_for();cases+=1
            before=len(actions)
            page.goto("https://fixture.invalid/?editor")
            page.wait_for_load_state("networkidle")
            assert len(actions)==before and page.get_by_role("button",name="الأداء",exact=True).count()==0;cases+=1
            assert not errors,errors;assert not unexpected,unexpected;cases+=1
            print(f"PASS {width}px owner, partial data, malformed result, stale token, non-owner and overflow")
            page.close()
        browser.close()
        print(f"PASS {cases} local browser checks; no external requests")
