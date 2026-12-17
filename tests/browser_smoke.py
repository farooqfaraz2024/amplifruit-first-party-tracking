"""Optional browser integration test: install playwright + chromium or set CHROMIUM_PATH."""
import os, subprocess, tempfile, time, json
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
def run():
    with tempfile.TemporaryDirectory() as tmp:
        env={**os.environ,"EVENT_DB":tmp+"/browser.db","AMPLITUDE_ENABLED":"false","BIGQUERY_ENABLED":"false","SGTM_ENABLED":"false"}
        log=open(tmp+"/server.log","w")
        server=subprocess.Popen(["python","-m","uvicorn","main:app","--host","127.0.0.1","--port","8765"],cwd=ROOT,env=env,stdout=log,stderr=log)
        base="http://127.0.0.1:8765"
        try:
            for i in range(50):
                try:
                    urlopen(base+"/health",timeout=1);break
                except OSError: time.sleep(.1)
            with sync_playwright() as pw:
                args={"headless":True,"args":["--no-sandbox"]}
                if os.getenv("CHROMIUM_PATH"): args["executable_path"]=os.environ["CHROMIUM_PATH"]
                browser=pw.chromium.launch(**args)
                page=browser.new_page(viewport={"width":1280,"height":900})
                errors=[]; failures=[]; payloads=[]; external=[]
                page.on("pageerror",lambda err:errors.append(str(err)))
                def response(r):
                    if "/api/events" in r.url:
                        payloads.append(r.request.post_data_json)
                        if r.status>=400:
                            try: failures.append((r.request.post_data_json["event_type"],r.status,r.json()))
                            except Exception: failures.append((r.url,r.status,"unreadable"))
                page.on("response",response)
                page.on("request",lambda req:external.append(req.url) if not req.url.startswith(base) else None)
                def wait(): page.wait_for_timeout(300)
                page.goto(base); wait(); assert not payloads, "events before consent"
                page.locator("#analyticsConsent").check();wait()
                page.goto(base+"/account.html");wait()
                page.locator("#signup input[name=name]").fill("Demo Shopper")
                page.locator("#signup input[name=email]").fill("demo@example.test")
                page.locator("#signup button").click()
                page.locator("#member").wait_for(state="visible");wait()
                page.goto(base+"/product.html?id=F-101&from=Direct");wait()
                page.locator("#wish").click();page.locator("#add").click();wait()
                page.goto(base+"/cart.html");wait()
                page.locator("input[name=code]").fill("FRESH10");page.locator("#couponForm button").click();wait()
                page.locator("#checkout").click();page.wait_for_url("**/checkout-shipping.html");wait()
                page.locator("input[name=phone]").fill("0000000000")
                page.locator("input[name=address]").fill("Demo Street")
                page.locator("#form button").click();page.wait_for_url("**/checkout-payment.html");wait()
                page.locator("input[name=decline]").check();page.locator("#form button").click();wait()
                page.locator("input[name=decline]").uncheck();page.locator("#form button").click();page.wait_for_url("**/checkout-review.html");wait()
                page.locator("#place").click();page.wait_for_url("**/confirmation.html?order=*");wait()
                page.locator("#rate [data-score]").last.click();wait()
                page.goto(base+"/account.html");wait();page.locator("button[data-act=refund]").first.click();wait()
                page.goto(base+"/search.html?q=demo%40example.test");wait()
                page.goto(base+"/shop.html");wait();page.locator("#category").select_option("Tropical");wait()
                if os.getenv("SCREENSHOT_PATH"): page.screenshot(path=os.environ["SCREENSHOT_PATH"],full_page=True)
                page.goto(base+"/simulator.html");wait();page.locator("#users").fill("5");page.locator("#go").click()
                page.wait_for_function("document.querySelector('#go').disabled === false",timeout=60000);wait()
                print("Simulator accepted/failed:",page.locator("#sOk").inner_text(),page.locator("#sErr").inner_text())
                count=len(payloads)
                page.locator("#analyticsConsent").uncheck();page.goto(base+"/product.html?id=F-101");wait();page.locator("#add").click();wait()
                assert len(payloads)==count,"events sent after opt-out"
                event_types={x["event_type"] for x in payloads}
                assert {"Product Viewed","Product Added","Checkout Started","Shipping Info Entered","Payment Failed","Order Completed","Order Refunded","revenue_amount","$identify"}.issubset(event_types),event_types
                assert all("demo@example.test" not in json.dumps(x) and "Demo Shopper" not in json.dumps(x) and "Demo Street" not in json.dumps(x) for x in payloads)
                assert not external,external
                assert not errors,errors
                assert not failures,failures
                print("Browser smoke passed:", len(payloads),"accepted POST responses;",len(event_types),"event types; no third-party requests; consent, checkout, refund, simulator and PII checks passed.")
                browser.close()
        finally:
            server.terminate();server.wait(timeout=10);log.close()
if __name__=="__main__": run()
