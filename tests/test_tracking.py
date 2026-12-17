import copy
import os
import tempfile
import subprocess
import json
import shutil
import time
import unittest
from uuid import uuid4
from unittest.mock import patch, Mock
from fastapi.testclient import TestClient
from main import app
from backend import collector, config, destinations, worker

def event(kind="Product Viewed", props=None, **kw):
    now = int(time.time()*1000)
    base = {"event_id": str(uuid4()),"event_type":kind,"device_id":str(uuid4()),"timestamp":now,
            "session_id":now-100,"analytics_consent":True,"schema_version":"1.0",
            "properties":props if props is not None else {"product_id":"F-101","product_name":"Alphonso Mango","category":"Tropical","price":24,"currency":"AED","source":"Direct","rating":4.8,"origin":"India"}}
    return {**base,**kw}

class TrackingTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {"EVENT_DB":self.tmp.name+"/test.db","AMPLITUDE_ENABLED":"false","BIGQUERY_ENABLED":"false","SGTM_ENABLED":"false"})
        self.env.start()
        self.client=TestClient(app)
    def tearDown(self):
        self.client.close()
        self.env.stop()
        self.tmp.cleanup()
    def post(self,e):
        return self.client.post("/api/events", json=e)
    def test_valid_storage(self):
        e=event(); self.assertEqual(self.post(e).json()["status"],"accepted")
        self.assertEqual(self.client.get("/api/stats").json()["event_count"],1)
    def test_duplicate_id(self):
        e=event(); self.post(e)
        self.assertEqual(self.post(e).json()["status"],"duplicate")
        self.assertEqual(collector.stats()["event_count"],1)
    def test_payload_conflict(self):
        e=event(); self.post(e); e["properties"]["price"]=99
        self.assertEqual(self.post(e).status_code,409)
    def test_no_consent_no_storage(self):
        self.assertEqual(self.post(event(analytics_consent=False)).json()["status"],"discarded")
        self.assertEqual(collector.stats()["event_count"],0)
    def test_unknown_event(self):
        self.assertEqual(self.post(event("Not planned")).status_code,422)
    def test_missing_required_property(self):
        e=event(); del e["properties"]["product_id"]; self.assertEqual(self.post(e).status_code,422)
    def test_bad_data_type(self):
        e=event(); e["properties"]["price"]="24"; self.assertEqual(self.post(e).status_code,422)
    def test_reject_pii(self):
        e=event(); e["properties"]["email"]="test@example.com";self.assertEqual(self.post(e).status_code,422)
        e=event("Products Searched",{"query":"test@example.com","results_count":0,"has_results":False})
        self.assertEqual(self.post(e).status_code,422)
    def test_reject_email_identity(self):
        self.assertEqual(self.post(event(user_id="test@example.com")).status_code,422)
    def test_bad_session(self):
        e=event(); e["session_id"]=e["timestamp"]+1;self.assertEqual(self.post(e).status_code,422)
    def test_malformed_json(self):
        self.assertEqual(self.client.post("/api/events",content="{",headers={"content-type":"application/json"}).status_code,400)
    def test_wrong_content_type(self):
        self.assertEqual(self.client.post("/api/events",content="{}").status_code,415)
    def test_size_limit(self):
        self.assertEqual(self.client.post("/api/events",content="x"*65537,headers={"content-type":"application/json"}).status_code,413)
    def test_purchase_deduplication(self):
        p={"order_id":"ORD-ABCDE","checkout_id":"CHK-ABCDE","revenue":35.2,"subtotal":24,"discount":0,"shipping":10,"tax":1.2,"currency":"AED","coupon_code":"none","item_count":1,"payment_method":"card","shipping_method":"standard","delivery_city":"Dubai","products":[{"product_id":"F-101","product_name":"Alphonso Mango","category":"Tropical","price":24,"quantity":1}]}
        self.assertEqual(self.post(event("Order Completed",p)).json()["status"],"accepted")
        self.assertEqual(self.post(event("Order Completed",p)).json()["reason"],"business_key")
    def test_identify_operations(self):
        e=event("$identify",{},user_properties={"$set":{"membership_tier":"Basic"}})
        self.assertEqual(self.post(e).status_code,200)
        e["event_id"]=str(uuid4());e["user_properties"]={"$set":{"name":"person"}}
        self.assertEqual(self.post(e).status_code,422)
    def test_amplitude_transform(self):
        e=event(user_id=str(uuid4()));out=destinations.amplitude_event(e)
        self.assertEqual(out["insert_id"],e["event_id"])
        self.assertEqual(out["time"],e["timestamp"])
        self.assertEqual(out["session_id"],e["session_id"])
        self.assertEqual(out["user_id"],e["user_id"])
        self.assertEqual(out["event_properties"]["collection_method"],"first_party_http")
        self.assertNotIn("analytics_consent",out)
    def test_revenue_transform(self):
        e=event("revenue_amount",{"$productId":"F-101","$price":-5,"$quantity":2,"$revenueType":"refund","$currency":"AED","product_name":"Alphonso Mango","category":"Tropical","order_id":"ORD-ABCDE"})
        self.assertEqual(self.post(e).status_code,200);r=destinations.amplitude_event(e)
        self.assertEqual((r["price"],r["quantity"],r["revenueType"]),(-5,2,"refund"))
    def test_amplitude_request(self):
        e=event(); r=Mock(status_code=200);r.json.return_value={"code":200,"events_ingested":1}
        with patch.dict(os.environ,{"AMPLITUDE_API_KEY":"dummy","AMPLITUDE_SERVER_ZONE":"US"}), patch("backend.destinations.httpx.post",return_value=r) as send:
            destinations.amplitude(e,"")
            self.assertEqual(send.call_args.args[0],"https://api2.amplitude.com/2/httpapi")
            self.assertEqual(send.call_args.kwargs["json"]["events"][0]["insert_id"],e["event_id"])
    def test_durable_outbox_delivery(self):
        with patch.dict(os.environ,{"AMPLITUDE_ENABLED":"true"}):
            e=event();self.post(e)
            with patch.dict(worker.ADAPTERS,{"amplitude":Mock()}) as adapter:
                self.assertEqual(worker.drain_once(),1)
                self.assertEqual(worker.drain_once(),0)
                adapter["amplitude"].assert_called_once()
            self.assertEqual(collector.stats()["deliveries"][0]["status"],"delivered")
    def test_outbox_retry(self):
        with patch.dict(os.environ,{"AMPLITUDE_ENABLED":"true"}):
            self.post(event())
            failing=Mock(side_effect=destinations.DeliveryError("HTTP 429"))
            with patch.dict(worker.ADAPTERS,{"amplitude":failing}): worker.drain_once()
            with collector.db() as c:
                row=c.execute("SELECT status,attempts,next_attempt FROM deliveries").fetchone()
                self.assertEqual((row["status"],row["attempts"]),("pending",1));self.assertGreater(row["next_attempt"],time.time())
    def test_outbox_terminal(self):
        with patch.dict(os.environ,{"AMPLITUDE_ENABLED":"true"}):
            self.post(event())
            with patch.dict(worker.ADAPTERS,{"amplitude":Mock(side_effect=destinations.DeliveryError("HTTP 400",False))}): worker.drain_once()
            self.assertEqual(collector.stats()["deliveries"][0]["status"],"failed")
    def test_sgtm_request(self):
        e=event();r=Mock(status_code=200)
        with patch.dict(os.environ,{"SGTM_URL":"https://test.example/collect","SGTM_TOKEN":"dummy"}), patch("backend.destinations.httpx.post",return_value=r) as send:
            destinations.sgtm(e,"")
            self.assertEqual(send.call_args.kwargs["json"]["event_name"],e["event_type"])
            self.assertIs(send.call_args.kwargs["json"]["analytics_consent"],True)
            self.assertEqual(send.call_args.kwargs["headers"]["X-Collector-Token"],"dummy")
    @unittest.skipUnless(shutil.which("node"), "Node.js needed for simulator contract test")
    def test_simulator_contract(self):
        count=0
        for seed in ("42","97","123"):
            out=subprocess.check_output(["node","tests/simulator_contract.cjs"],cwd=config.ROOT,env={**os.environ,"SIM_SEED":seed})
            events=json.loads(out)
            # Real HTTP endpoint in-process, not just schema validation.
            for e in events:
                response=self.post(e)
                self.assertEqual(response.status_code,200,(e["event_type"],response.text))
                count+=1
        self.assertGreater(count,100)
        self.assertEqual(collector.stats()["event_count"],count)
        print(f"Simulator cross-language integration: {count} events accepted")
    def test_static_no_sdk(self):
        self.assertEqual(self.client.get("/").status_code,200)
        self.assertNotIn("amplitude-min",self.client.get("/").text)
        self.assertEqual(self.client.get("/assets/amplitude-min.umd.js").status_code,404)

if __name__ == "__main__":
    unittest.main()
