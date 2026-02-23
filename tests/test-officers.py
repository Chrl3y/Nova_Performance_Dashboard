import urllib.request
import json
import time

print('Testing officers endpoint (all branches)...')
start = time.time()

try:
    r = urllib.request.urlopen('http://localhost:3000/api/nova/officers?period=month', timeout=20)
    elapsed = time.time() - start
    data = json.loads(r.read().decode())
    
    if isinstance(data, list):
        print(f'✓ Got {len(data)} officers in {elapsed:.1f}s')
        if len(data) > 0:
            first = data[0]
            print(f'  First: {first.get("officerName", "?")} from {first.get("branchName", "?")}')
    else:
        print(f'Response type: {type(data).__name__}')
        print(f'Keys: {list(data.keys())[:5] if isinstance(data, dict) else "N/A"}')
        
except Exception as e:
    elapsed = time.time() - start
    print(f'✗ Error after {elapsed:.1f}s: {type(e).__name__}: {str(e)[:100]}')
