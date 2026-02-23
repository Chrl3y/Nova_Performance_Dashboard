import urllib.request
import urllib.error
import json
import ssl
from datetime import datetime, timedelta

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

# Get session
print("Testing KPI SQL queries directly...")
auth_req = urllib.request.Request(
    'https://reports.nova.helaplus.com/api/session',
    data=json.dumps({
        'username': 'charleso@novamicrofinance.com',
        'password': 'Charleso123'
    }).encode(),
    headers={'Content-Type': 'application/json'}
)

try:
    r = urllib.request.urlopen(auth_req, context=ctx, timeout=5)
    data = json.loads(r.read().decode())
    session_id = data.get('id')
    print(f"✓ Session obtained\n")
except Exception as e:
    print(f"✗ Auth failed: {e}")
    exit(1)

# Define SQL queries from KPI endpoint (for month period)
queries = [
    ("Disbursements (month)", """
        SELECT COUNT(*) AS loan_count, COALESCE(SUM(l.principal_disbursed_derived),0) AS total
        FROM m_loan l 
        WHERE DATE(l.disbursal_date) >= DATE_TRUNC('month', CURDATE())
        AND l.loan_status_id IN (300,500,602)
    """),
    ("Collections (month)", """
        SELECT COUNT(*) AS txn_count, COALESCE(SUM(lt.amount),0) AS total
        FROM m_loan_transaction lt
        WHERE lt.transaction_type_enum = 2
        AND lt.is_reversed = 0
        AND DATE(lt.created_date) >= DATE_TRUNC('month', CURDATE())
    """),
    ("Active Loans", """
        SELECT COUNT(*) AS active_loans,
               COUNT(DISTINCT l.client_id) AS active_clients,
               COALESCE(SUM(l.principal_outstanding_derived),0) AS total_outstanding
        FROM m_loan l WHERE l.loan_status_id = 300
    """),
]

# Test each query
for query_name, sql in queries:
    print(f"Testing: {query_name}")
    try:
        query_req = urllib.request.Request(
            'https://reports.nova.helaplus.com/api/dataset',
            data=json.dumps({
                'database': 2,
                'type': 'native',
                'native': { 'query': sql }
            }).encode(),
            headers={
                'Content-Type': 'application/json',
                'X-Metabase-Session': session_id
            }
        )
        r = urllib.request.urlopen(query_req, context=ctx, timeout=15)
        result = json.loads(r.read().decode())
        rows = result.get('data', {}).get('rows', [])
        print(f"  ✓ Success! Rows: {rows}\n")
    except urllib.error.HTTPError as e:
        error_msg = e.read().decode()
        print(f"  ✗ Status {e.code}")
        print(f"     Error: {error_msg[:200]}\n")
    except Exception as e:
        print(f"  ✗ Exception: {e}\n")

print("=" * 60)
print("If all queries above work, then the problem is in:")
print("  1. How the server.js constructs the session")
print("  2. How the server.js sends the query")
print("  3. Server-specific HTTPS/SSL configuration")
