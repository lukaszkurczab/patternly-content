"""One-off (branch content/qa-cert-aws-template-leaks, not merged): SAA prompt full stops and snake_case tag removal. Usage: python3 aws_fix.py <root>"""
import json,glob,os,re,sys
root=sys.argv[1]
ACR={'az':'AZ','rds':'RDS','tgw':'Transit Gateway','dms':'DMS','ebs':'EBS','efs':'EFS','fsx':'FSx','s3':'S3','nat':'NAT','cdn':'CDN','vpc':'VPC','cur':'CUR','ec2':'EC2','kms':'KMS','iops':'IOPS','gp3':'gp3','io2':'io2','sp':'Savings Plans','ri':'Reserved Instance','api':'API','sqs':'SQS','sns':'SNS','dx':'Direct Connect','vpn':'VPN','gwlb':'GWLB','alb':'ALB','nlb':'NLB','ip':'IP','ipv4':'IPv4','ipv6':'IPv6'}
def words(tag): return ' '.join(ACR.get(w,w) for w in tag.split('_')).replace('on demand','on-demand')
TAG=re.compile(r'\b[a-z0-9]+(?:_[a-z0-9]+)+\b')
GEN=[re.compile(r'^This option ignores the ([a-z0-9_]+) decision boundary'),re.compile(r'^The decision preserves the (?:stated )?([a-z0-9_]+) boundary')]
nq=np_=nt=0
for f in sorted(glob.glob(os.path.join(root,'content/aws-certified-solutions-architect-associate/*/*.json'))):
    raw=open(f).read(); qs=json.loads(raw); touched=False
    for q in qs:
        ch=False
        p=q['prompt']; np2=re.sub(r'([a-z0-9)]) (Which|What|How) ',r'\1. \2 ',p,count=1)
        if np2!=p: q['prompt']=np2; np_+=1; ch=True
        fb=q['feedback']
        def rep(t):
            for g in GEN:
                m=g.match(t)
                if m: return t.replace(m.group(1),words(m.group(1)),1)
            return t
        r=rep(fb['reason'])
        if r!=fb['reason']: fb['reason']=r; nt+=1; ch=True
        for m in fb['messages']:
            r=rep(m['text'])
            if r!=m['text']: m['text']=r; nt+=1; ch=True
        if ch: nq+=1; touched=True
    if touched:
        nl='\n' if raw.endswith('\n') else ''
        assert json.dumps(json.loads(raw),sort_keys=True,separators=(',',':'),ensure_ascii=False)+nl==raw, f
        open(f,'w').write(json.dumps(qs,sort_keys=True,separators=(',',':'),ensure_ascii=False)+nl)
print('questions',nq,'prompts',np_,'feedback texts',nt)
