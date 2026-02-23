import urllib.request
import json

endpoints = [
    ('/api/nova/kpis?period=month', 'KPIs'),
    ('/api/nova/branches?period=month', 'Branches'),
    ('/api/nova/officers?period=month', 'Officers (all)')
]

print("Testing API Endpoints:")
print("=" * 60)

for ep, name in endpoints:
    try:
        r = urllib.request.urlopen(f'http://localhost:3000{ep}', timeout=10)
        data = json.loads(r.read().decode())
        
        if 'data' in data:
            data_val = data['data']
            if isinstance(data_val, dict):
                print(f"✓ {name:20} Dict with keys: {list(data_val.keys())[:5]}")
            elif isinstance(data_val, list):
                print(f"✓ {name:20} List with {len(data_val)} items")
            else:
                print(f"✓ {name:20} Type: {type(data_val).__name__}")
        else:
            print(f"✓ {name:20} Response keys: {list(data.keys())}")
            
    except Exception as e:
        print(f"✗ {name:20} Error: {str(e)[:50]}")

print("=" * 60)
