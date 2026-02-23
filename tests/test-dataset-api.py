import urllib.request
import urllib.error
import json
import ssl

# Get session
print("1. Getting Metabase session...")
auth_req = urllib.request.Request(
    'https://reports.nova.helaplus.com/api/session',
    data=json.dumps({
        'username': 'charleso@novamicrofinance.com',
        'password': 'Charleso123'
    }).encode(),
    headers={'Content-Type': 'application/json'}
)

try:
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    r = urllib.request.urlopen(auth_req, context=ctx, timeout=5)
    data = json.loads(r.read().decode())
    session_id = data.get('id')
    print(f"✓ Session ID: {session_id[:30]}...")
except Exception as e:
    print(f"✗ Auth failed: {e}")
    exit(1)

# Test dataset API
print("\n2. Testing /api/dataset endpoint...")
dataset_req = urllib.request.Request(
    'https://reports.nova.helaplus.com/api/dataset',
    data=json.dumps({
        'database': 2,
        'type': 'native',
        'native': { 'query': 'SELECT 1 AS test' }
    }).encode(),
    headers={
        'Content-Type': 'application/json',
        'X-Metabase-Session': session_id
    }
)

try:
    r = urllib.request.urlopen(dataset_req, context=ctx, timeout=10)
    body = r.read().decode()
    print(f"✓ Status 200")
    result = json.loads(body)
    print(f"✓ Query result: {str(result)[:100]}...")
except urllib.error.HTTPError as e:
    print(f"✗ Status {e.code}: {e.read().decode()[:500]}")
except Exception as e:
    print(f"✗ Error: {type(e).__name__}: {e}")
