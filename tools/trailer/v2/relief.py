"""Skins as they would be built: welded, flush, few openings. 'shield': large bumper panels in a regular lattice, thin sealed joints, some flush service doors. 'ring': tank wall of welded steel rings. 4096 px = 20.48 m, no seam at the rims."""
import sys,numpy as np; from scipy.ndimage import gaussian_filter as G, gaussian_filter1d as G1
from PIL import Image,ImageDraw,ImageFont
P=4096; M=P/20.48; T=20.48; HERE=__import__('os').environ.get('TRAILER','.')+'/'; kind=sys.argv[1]; R=np.random.default_rng(4)
h=np.zeros((P,P),np.float32); tone=h+.5; mark=h*0; src=h*0
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
nz=lambda s,seed:(lambda q:(q-q.mean())/q.std())(G(np.random.default_rng(seed).normal(size=(P,P)).astype(np.float32),s,mode='wrap'))
def win(x,y,w,hh,pad=.08): a,b,c,d=[int(round(v*M)) for v in(x-w/2-pad,x+w/2+pad,y-hh/2-pad,y+hh/2+pad)]; X=np.arange(a,b); Y=np.arange(c,d); return np.ix_(Y%P,X%P),((X+.5)/M-x)[None,:],((Y+.5)/M-y)[:,None]
def box(X,Y,w,hh,r): qx=np.abs(X)-w/2+r; qy=np.abs(Y)-hh/2+r; return -(np.hypot(np.maximum(qx,0),np.maximum(qy,0))+np.minimum(np.maximum(qx,qy),0)-r)
def line(d,wd,D): return -D*(1-S(wd*.45,wd,np.abs(d)))
def text(t,x,y,size,v=1.): f=ImageFont.truetype(HERE+'assets/b612b.ttf',int(size*M)); b=f.getbbox(t); im=Image.new('L',(b[2]-b[0]+2,b[3]-b[1]+2),0); ImageDraw.Draw(im).text((1-b[0],1-b[1]),t,font=f,fill=255); a=np.asarray(im,np.float32)[::-1]/255; i=np.ix_((np.arange(a.shape[0])+int(y*M))%P,(np.arange(a.shape[1])+int((x)*M)-a.shape[1]//2)%P); mark[i]=np.maximum(mark[i],a*v)
def door(x,y,w,hh,label,r=.10): # flush, held by quarter-turn locks, its name below
    i,X,Y=win(x,y,w,hh); d=box(X,Y,w,hh,r); h[i]+=line(d,.014,.010); mark[i]=np.maximum(mark[i],.55*(np.abs(d+.055)<.010)); n=max(2,int(w/.28)); m=max(2,int(hh/.28))
    for a,b in [(k,s*(hh/2-.05)) for k in np.linspace(-w/2+.10,w/2-.10,n) for s in(-1,1)]+[(s*(w/2-.05),k) for k in np.linspace(-hh/2+.16,hh/2-.16,m) for s in(-1,1)]: j,U,V_=win(x+a,y+b,.04,.04,.02); q=np.hypot(U,V_); h[j]+=line(q-.017,.005,.004); h[j]-=.003*(np.abs(V_+0*U)<.003)*(q<.013)
    text(label,x,y-hh/2-.20,.075)
if kind=='shield':
    W,H=T/3,T/6
    for r in range(6):
        for c in range(3):
            x,y=(c+.5+.5*(r%2))*W,(r+.5)*H; i,X,Y=win(x,y,W,H,0); d=box(X,Y,W,H,.05); h[i]+=line(d,.016,.012)[...]; src[i]=np.maximum(src[i],np.exp(-d/.03)*.5); q=tone[i]; q[:]=np.clip(R.normal(.5,.13),0,1); tone[i]=q
            h[i]+=R.normal(0,.0016)*np.cos(np.pi*X/W)*np.cos(np.pi*Y/H)*(1+.5*np.cos(2*np.pi*X/W*R.integers(1,3)))
            if (r,c) in((0,1),(2,0),(4,2)): door(x+W*.27,y+.1,.9,.7,('ACCESS 31','PUMP 2','VALVE 7')[r//2])
            if (r,c)==(3,1): # a coupling for hoses, under a round lid
                j,U,V_=win(x-1.9,y,.8,.8); q=np.hypot(U,V_); h[j]+=line(q-.30,.013,.010)+line(q-.22,.008,.005); mark[j]=np.maximum(mark[j],.8*(np.abs(q-.37)<.014)); text('FILL N2',x-1.9,y-.56,.07)
    h+=.00035*nz(3,2)+.0011*nz(70,3)
elif kind=='plate': # shield plates of a ship in service: lattice with flush screws, service doors, duct covers, patches
    W,H=T/5,T/10; LAB=['ACCESS 31','PUMP 2','VALVE 7','BUS B','SENSE 4','COOLANT','FILTER','ACCESS 12','RELAY','DRAIN']; L_=iter(LAB*3)
    for r in range(10):
        for c in range(5):
            x,y=(c+.5+.5*(r%2))*W,(r+.5)*H; i,X,Y=win(x,y,W,H,0); d=box(X,Y,W,H,.03); h[i]+=line(d,.018,.013); src[i]=np.maximum(src[i],np.exp(-d/.03)*.55); q=tone[i]; q[:]=np.clip(R.normal(.5,.16),0,1) if R.random()>.12 else R.choice((.02,.98)); tone[i]=q
            h[i]+=R.normal(0,.0022)*np.cos(np.pi*X/W)*np.cos(np.pi*Y/H)
            for k in np.arange(-W/2+.17,W/2-.1,.34): # countersunk screws
                for s in(-1,1): j,U,V_=win(x+k,y+s*(H/2-.075),.05,.05,.02); q=np.hypot(U,V_); h[j]+=line(q-.016,.006,.005)-.0022*(q<.013); src[j]=np.maximum(src[j],.5*(q<.024))
            k=R.random()
            if k<.26: door(x+R.choice((-.9,0,.9)),y+.12,R.choice((.7,.95,1.3)),.72,next(L_))
            elif k<.36: # slotted outlet, four rows
                xx=x+R.choice((-.8,.8)); i,X,Y=win(xx,y,1.1,.62); d=box(X,Y,1.1,.62,.06); h[i]+=line(d,.014,.01); t=((Y+.31)/.155)%1; m=(box(X,Y,.96,.5,.04)>0); h[i]-=.045*m*S(.05,.2,t)*(1-S(.45,.6,t)); src[i]=np.maximum(src[i],m*.9)
            elif k<.44: # coupling for a hose
                j,U,V_=win(x-.9,y,.8,.8); q=np.hypot(U,V_); h[j]+=line(q-.27,.013,.012)+line(q-.19,.008,.006)+.012*(1-S(.17,.185,q)); mark[j]=np.maximum(mark[j],.8*(np.abs(q-.34)<.014)); text(str(R.choice(('FILL N2','FILL O2','H2O','GND'))),x-.9,y-.53,.07)
            elif k<.51: # a patch over a hole, welded on
                xx,w_,h_=x+R.uniform(-.8,.8),R.uniform(.5,1.1),R.uniform(.4,.8); i,X,Y=win(xx,y,w_,h_); d=box(X,Y,w_,h_,.14); h[i]+=.012*S(-.004,.008,d)+.006*np.exp(-(d/.014)**2); q=tone[i]; q[d>0]=R.choice((.0,1.)); tone[i]=q; src[i]=np.maximum(src[i],np.exp(-(d/.03)**2)*.8)
            elif k<.58: text(str(R.choice(('NO STEP','LIFT HERE','FRAME 31','FRAME 46'))),x,y-.04,.12,.8)
    for y in(T*.15,T*.55,T*.85): # covered cable runs, straight through
        i,X,Y=win(T/2,y,T,.26,0) if 0 else win(T/2,y,T,.34,0); h[i]+=.030*S(0,.02,.13-np.abs(Y))*np.ones_like(X); xs=(X+T/2)%1.024; h[i]+=.010*(np.abs(xs-.512)<.03)*(np.abs(Y)<.155); src[i]=np.maximum(src[i],np.exp(-((np.abs(Y)-.15)/.03)**2)*.6*np.ones_like(X))
    h+=.0005*nz(3,2)+.0016*nz(70,3)
elif kind=='grid': # milled frame: pockets between ribs, the way tank and wing walls are made
    n=24; W=T/n
    for r in range(n):
        for c in range(n): x,y=(c+.5)*W,(r+.5)*W; i,X,Y=win(x,y,W,W,0); d=box(X,Y,W-.05-.05*((c%4)==0),W-.05,.06); h[i]-=.058*S(0,.012,d); src[i]=np.maximum(src[i],.5*(np.abs(d-.03)<.03)); tone[i]=.5+.25*((c//4+r//4)%2)-.12
    for k in range(9): # lines carried over the ribs, all the same way, clamped at every fourth rib
        y=T*(k+.5)/9; rr=(.035,.06,.045)[k%3]
        for j in range((3,1,2)[k%3]): i,X,Y=win(T/2,y+j*rr*2.6,T,2*rr,0); h[i]=np.maximum(h[i],.01+1.3*rr*np.sqrt(np.clip(1-(Y/rr)**2,0,1))*np.ones_like(X)); q=tone[i]; q[np.broadcast_to(np.abs(Y)<rr,q.shape)]=(.95,.1,.7)[k%3]; tone[i]=q; xs=(X+T/2)%(W*4); m=(np.abs(xs-W*2)<.03)*(np.abs(Y)<rr*1.25); h[i]=np.where(m>0,.02+1.5*rr,h[i])
else:
    W=T/12
    for c in range(12):
        x=(c+.5)*W; i,X,Y=win(x,T/2,W,T,0); h[i]+=.0045*np.exp(-((np.abs(X)-W/2)/.014)**2)-.006*np.exp(-((np.abs(X)-W/2)/.16)**2); tone[i]=np.clip(R.normal(.5,.14),0,1); yy=R.uniform(0,T); j,U,V_=win(x,yy,W,.4); h[j]+=.004*np.exp(-(V_/.012)**2)-.004*np.exp(-(V_/.12)**2)
    big=nz(60,5); q=nz(24,6); h+=.0016*G(big,(0,0))+.0007*q # thin sheet, slightly buckled between the seams
for _ in range(500 if kind!='plate' else 1100): # hits by grains of dust: small pits with a bright rim
    x,y=R.uniform(0,T,2); r=R.exponential(.004)+.004; i,X,Y=win(x,y,2*r,2*r,.02); q=np.hypot(X,Y); h[i]+=-.004*np.exp(-(q/r)**2)+.0015*np.exp(-((q-1.5*r)/(.5*r))**2); src[i]=np.maximum(src[i],.5*(q<2*r))
cav=np.clip((G(h,4,mode='wrap')-h)*(130 if kind!='grid' else 22),0,1); e=np.clip((h-G(h,2.5,mode='wrap'))*(260 if kind!='grid' else 60),0,1)*S(.4,1.6,nz(16,8))
a=src*S(-.2,1.6,nz(5,9))
for s in(1,2,4,8,16,32,64,128,256): a=np.maximum(a,np.roll(a,-s,axis=1)*(.5**(s/(1.5*M))))
dirt=np.clip(G1(a,2,axis=0,mode='wrap')*.55*S(-.8,1.2,nz(30,10))+.22*S(.1,1.9,nz(110,11)+.5*nz(18,12)),0,1); tone=np.clip(tone+.045*nz(150,13)+.02*nz(20,14),0,1); mark*=1-.75*S(.9,1.5,nz(5,15)+.4*nz(25,16)); print(kind,h.min(),h.max())
Image.fromarray((np.clip(np.clip(h,-.0620,.0620)*8+.5,0,1)*65535).astype(np.uint16)[::-1]).save(HERE+f'v2/rel_{kind}_h.png') # 1 = 0.125 m
C=lambda *a:Image.fromarray((np.clip(np.stack(a,-1),0,1)*255).astype(np.uint8)[::-1]); C(tone,cav,e).save(HERE+f'v2/rel_{kind}_m.png'); C(dirt,mark,h*0).save(HERE+f'v2/rel_{kind}_d.png')
