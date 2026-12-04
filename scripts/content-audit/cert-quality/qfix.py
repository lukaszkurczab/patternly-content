"""Apply exact text substitutions to single questions of a bank, keeping IDs and the compact JSON layout.
Usage: python3 qfix.py <content repo root> <trackId> <ops.txt>
ops.txt lines:  QUESTION_ID ::: old text ::: new text   (replaces old with new in every string of that question;
errorCorrection embeds the wrong-option messages, so message edits propagate there too). Lines starting # are ignored."""
import json,glob,os,sys
root,track,ops=sys.argv[1:4]
files=glob.glob(os.path.join(root,'content',track,'**','*.json'),recursive=True)
data={f:json.load(open(f)) for f in files}
idx={q['questionId']:(f,q) for f,d in data.items() for q in d}
def sub(o,a,b):
    if isinstance(o,str): return o.replace(a,b)
    if isinstance(o,list): return [sub(x,a,b) for x in o]
    if isinstance(o,dict): return {k:sub(v,a,b) for k,v in o.items()}
    return o
touched=set(); miss=0
for line in open(ops):
    line=line.rstrip('\n')
    if not line.strip() or line.startswith('#'): continue
    qid,a,b=[x.strip() for x in line.split(' ::: ')]
    if qid not in idx: print('NO QUESTION',qid); miss+=1; continue
    f,q=idx[qid]
    if a not in json.dumps(q,ensure_ascii=False): print('MISSING',qid,a[:60]); miss+=1; continue
    new=sub(q,a,b); q.clear(); q.update(new); touched.add(f)
for f in touched:
    open(f,'w').write(json.dumps(data[f],sort_keys=True,separators=(',',':'),ensure_ascii=False))
print('files',len(touched),'missing',miss)
