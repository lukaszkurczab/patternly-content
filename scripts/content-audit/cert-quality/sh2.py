import sys;sys.path.insert(0,'.')
from show import *
from flags import ABS2
lst=[k for k,q in qs.items() if 'abs2_cue' in flags2(q)]
lo,hi=int(sys.argv[1]),int(sys.argv[2])
for k in lst[lo:hi]:
    q=qs[k];a=q['answer']['optionId'];msgs={m['targetId']:m['text'] for m in q['feedback']['messages']}
    print(k[6:],'|',q['prompt'])
    for o in q['interaction']['options']:
        t=o['text']
        if o['optionId']==a: print('  *',o['optionId'],t)
        else:
            hit='!' if ABS2.search(t) else ' '
            print('  ',hit,o['optionId'],t,'\n        ->',msgs[o['optionId']])
