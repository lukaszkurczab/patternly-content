"""python3 edit.py <repo root> <module...>; module defines E=[dict(id=,p=,o={optionId:text},m={optionId:message},r=,ec=bool)]
Updates prompt/option text/wrong-option messages/reason of AI-901 questions in place; rebuilds errorCorrection from the messages when it was their plain join (a custom text is kept and reported)."""
import json,glob,os,sys,importlib.util
root=sys.argv[1]; E=[]
for m in sys.argv[2:]:
    spec=importlib.util.spec_from_file_location('m',m); mod=importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); E+=mod.E
files=glob.glob(os.path.join(root,'content/microsoft-azure-ai-fundamentals-ai-901/*/*.json'))
data={f:json.load(open(f)) for f in files}; idx={q['questionId']:(f,q) for f,d in data.items() for q in d}
touched=set()
for e in E:
    f,q=idx['AI901-'+e['id']] if not e['id'].startswith('AI901') else idx[e['id']]
    if 'p' in e: q['prompt']=e['p']
    for oid,t in e.get('o',{}).items():
        [o for o in q['interaction']['options'] if o['optionId']==oid][0]['text']=t
    joined=' '.join(m['text'] for m in q['feedback']['messages'] if m['kind']=='wrong_option')
    rebuild=q['feedback']['details'].get('errorCorrection')==joined  # custom errorCorrection texts are left as written
    for oid,t in e.get('m',{}).items():
        [m for m in q['feedback']['messages'] if m['targetId']==oid][0]['text']=t
    if 'r' in e: q['feedback']['reason']=e['r']
    for k,v in e.get('d',{}).items(): q['feedback']['details'][k]=v
    if 'm' in e and not rebuild and 'errorCorrection' not in e.get('d',{}): print('kept custom errorCorrection:',q['questionId'])
    if 'm' in e and rebuild: q['feedback']['details']['errorCorrection']=' '.join(m['text'] for m in q['feedback']['messages'] if m['kind']=='wrong_option')
    touched.add(f)
for f in touched: open(f,'w').write(json.dumps(data[f],sort_keys=True,separators=(',',':'),ensure_ascii=False))
print('edited',len(E),'questions in',len(touched),'files')
