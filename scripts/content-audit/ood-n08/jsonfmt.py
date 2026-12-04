import json
FMTS=[dict(ensure_ascii=False,separators=(',',':')),dict(separators=(',',':')),dict(ensure_ascii=False,indent=2),dict(ensure_ascii=False,indent=1),dict(indent=2)]
def detect(raw):
    j=json.loads(raw)
    for kw in FMTS:
        for nl in ['','\n']:
            if json.dumps(j,**kw)+nl==raw: return kw,nl
    raise SystemExit('unknown format')
def dump(obj,fmt): kw,nl=fmt; return json.dumps(obj,**kw)+nl
