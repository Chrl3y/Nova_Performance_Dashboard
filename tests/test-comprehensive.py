import urllib.request
import urllib.error
import json
import ssl

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

# Step 1: Get session
print("=" * 60)
print("METABASE CONNECTIVITY TEST")
print("=" * 60)

print("\nStep 1: Authenticate with Metabase...")
try:
    auth_req = urllib.request.Request(
        'https://reports.nova.helaplus.com/api/session',
        data=json.dumps({
            'username': 'charleso@novamicrofinance.com',
            'password': 'Charleso123'
        }).encode(),
        headers={'Content-Type': 'application/json'}
    )
    r = urllib.request.urlopen(auth_req, context=ctx, timeout=5)
    data = json.loads(r.read().decode())
    session_id = data.get('id')
    print(f"✓ Session obtained: {session_id[:30]}...")
except Exception as e:
    print(f"✗ Auth failed: {e}")
    exit(1)

# Step 2: Test simple query
print("\nStep 2: Test simple SELECT 1 query (like test-dataset-api.py)...")
try:
    query_req = urllib.request.Request(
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
    r = urllib.request.urlopen(query_req, context=ctx, timeout=10)
    result = json.loads(r.read().decode())
    print(f"✓ Simple query works! Result: {result['data']['rows']}")
except urllib.error.HTTPError as e:
    print(f"✗ Status {e.code}: {e.read().decode()[:300]}")
except Exception as e:
    print(f"✗ Error: {e}")

# Step 3: Test COUNT(*) FROM m_loan  
print("\nStep 3: Test COUNT(*) from m_loan table...")
try:
    query_req = urllib.request.Request(
        'https://reports.nova.helaplus.com/api/dataset',
        data=json.dumps({
            'database': 2,
            'type': 'native',
            'native': { 'query': 'SELECT COUNT(*) as cnt FROM m_loan' }
        }).encode(),
        headers={
            'Content-Type': 'application/json',
            'X-Metabase-Session': session_id
        }
    )
    r = urllib.request.urlopen(query_req, context=ctx, timeout=10)
    result = json.loads(r.read().decode())
    count = result['data']['rows'][0][0] if result['data']['rows'] else 0
    print(f"✓ m_loan table exists with {count} rows")
except urllib.error.HTTPError as e:
    error_msg = e.read().decode()
    print(f"✗ Status {e.code}")
    # Try to understand the error
    if 'Table' in error_msg and 'does not exist' in error_msg:
        print(f"  → Table m_loan DOES NOT EXIST in Database 2")
    elif 'Unknown table' in error_msg:
        print(f"  → Table m_loan DOES NOT EXIST in Database 2")
    else:
        print(f"  → Error: {error_msg[:300]}")
except Exception as e:
    print(f"✗ Error: {e}")

# Step 4: List available tables
print("\nStep 4: List tables in Database 2...")
try:
    query_req = urllib.request.Request(
        'https://reports.nova.helaplus.com/api/database/2/tables',
        headers={
            'Content-Type': 'application/json',
            'X-Metabase-Session': session_id
        }
    )
    r = urllib.request.urlopen(query_req, context=ctx, timeout=10)
    tables = json.loads(r.read().decode())
    
    if isinstance(tables, list) and len(tables) > 0:
        print(f"✓ Found {len(tables)} table(s):")
        for tbl in tables[:10]:
            tbl_name = tbl.get('name', 'Unknown') if isinstance(tbl, dict) else str(tbl)
            print(f"  - {tbl_name}")
        if len(tables) > 10:
            print(f"  ... and {len(tables) - 10} more")
    else:
        print(f"✗ NO TABLES FOUND in Database 2")
        print(f"  This explains why KPI queries fail!")
        print(f"  Metabase needs to sync the database schema.")

except urllib.error.HTTPError as e:
    print(f"✗ Status {e.code}: {e.read().decode()[:300]}")
except Exception as e:
    print(f"✗ Error: {e}")

print("\n" + "=" * 60)
print("SUMMARY")
print("=" * 60)
print("If Step 4 shows NO TABLES:")
print("  → Run Metabase → Database → Nova → Sync Database")
print("  → Or use native SQL query with correct table names if using raw SQL")
