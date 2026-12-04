"""Usage: python3 rep.py <file.py> <repl.txt>; repl.txt has lines 'old ==> new' (exact text replacement, must occur once or more)."""
import sys
f,r=sys.argv[1:3]; s=open(f).read()
for line in open(r).read().split('\n'):
    if '==>' not in line: continue
    a,b=line.split(' ==> ',1)
    if a not in s: print('MISSING:',a[:70]); continue
    s=s.replace(a,b)
open(f,'w').write(s)
