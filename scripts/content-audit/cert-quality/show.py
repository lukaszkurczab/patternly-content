import os,sys,json
os.environ.setdefault('QROOT',os.path.abspath('../../..'));sys.path.insert(0,'.')
from dump import load
from flags import flags,flags2
qs={q['questionId']:q for q in load('microsoft-azure-ai-fundamentals-ai-901')}
def show(q):
    a=q['answer']['optionId'];msgs={m['targetId']:m['text'] for m in q['feedback']['messages']}
    print(q['questionId'],sorted(flags(q)|flags2(q)));print(' P:',q['prompt'])
    for o in q['interaction']['options']:
        print('  *' if o['optionId']==a else '   ',o['optionId'],'|',o['text'])
        if o['optionId']!=a: print('        ->',msgs.get(o['optionId']))
    print(' R:',q['feedback']['reason'])
if __name__=='__main__':
    for x in sys.argv[1:]:
        for k,q in qs.items():
            if k.endswith(x) or x=='ALL': show(q)
