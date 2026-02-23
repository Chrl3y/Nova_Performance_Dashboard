import urllib.request
import urllib.error
import json
import ssl

url = 'http://localhost:3000/api/nova/kpis?period=month'
print(f"Testing: {url}")

try:
    r = urllib.request.urlopen(url, timeout=10)
    data = json.loads(r.read().decode())
    print(f"✓ Status 200")
    print(f"Response: {json.dumps(data, indent=2)[:500]}")
except urllib.error.HTTPError as e:
    print(f"✗ HTTP Status {e.code}")
    body = e.read().decode()
    print(f"Response body:\n{body}")
except Exception as e:
    print(f"✗ Error: {type(e).__name__}: {e}")
