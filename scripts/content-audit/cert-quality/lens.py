"""List authored items whose key is >1.25x the longest distractor. Usage: python3 lens.py <modules...>"""
import sys,importlib.util,os
U={};PP=[]
for m in sys.argv[1:]:
    spec=importlib.util.spec_from_file_location('x',m); mod=importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); U.update(getattr(mod,'U',{})); PP.append(getattr(mod,'P',{}))
for P in PP:
    for (u,i),ch in P.items(): U[u][i-1].update(ch)
if True:
    for u,items in sorted(U.items()):
        for i,it in enumerate(items):
            L=[len(w[0]) for w in it['w']]; r=len(it['c'])/max(L)
            if r>float(__import__("os").environ.get("LT","1.25")): print(f"{u} #{i+1} r={r:.2f}\n  C({len(it['c'])}): {it['c']}\n" + '\n'.join(f"  W({len(w[0])}): {w[0]}" for w in it['w']))
