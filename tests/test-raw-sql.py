import urllib.request
import urllib.error
import json
import ssl

# Get session
print("Testing raw SQL query against Database 2...")
auth_req = urllib.request.Request(
    'https://reports.nova.helaplus.com/api/session',
    data=json.dumps({
        'username': 'charleso@novamicrofinance.com',
        'password': 'Charleso123'
    }).encode(),
    headers={'Content-Type': 'application/json'}
)

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

try:
    r = urllib.request.urlopen(auth_req, context=ctx, timeout=5)
    data = json.loads(r.read().decode())
    session_id = data.get('id')
    print(f"✓ Session obtained\n")
except Exception as e:
    print(f"✗ Auth failed: {e}")
    exit(1)

# Test raw SQL query
print("Testing raw SQL query: SELECT COUNT(*) FROM m_loan...")
query_req = urllib.request.Request(
    'https://reports.nova.helaplus.com/api/dataset/native',
    data=json.dumps({
        'native': {
            'query': 'SELECT COUNT(*) as loan_count FROM m_loan LIMIT 1'
        },
        'database': 2
    }).encode(),
    headers={
        'Content-Type': 'application/json',
        'X-Metabase-Session': session_id
    },
    method='POST'
)

try:
    r = urllib.request.urlopen(query_req, context=ctx, timeout=10)
    result = json.loads(r.read().decode())
    print(f"✓ Query succeeded!")
    print(f"  Status: 200")
    
    if 'data' in result:
        rows = result['data'].get('rows', [])
        cols = result['data'].get('cols', [])
        if rows:
            print(f"  Result: m_loan table exists with {rows[0][0]} rows")
        else:
            print(f"  Full result: {result}")
    else:
        print(f"  Result: {result}")
    
except urllib.error.HTTPError as e:
    error_msg = e.read().decode()
    print(f"✗ Status {e.code}")
    # Try to extract just the error message
    try:
        error_json = json.loads(error_msg)
        if 'message' in error_json:
            print(f"  Error: {error_json['message'][:500]}")
        else:
            print(f"  Error: {error_msg[:500]}")
    except:
        print(f"  Error: {error_msg[:500]}")
except Exception as e:
    print(f"✗ Exception: {e}")
