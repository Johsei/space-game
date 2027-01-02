"""All sound of the trailer, made from nothing: music, engines, air, and metal that is hit.
In space nothing is heard from outside; what there is comes through the own hull, dull and low. Only in air is there a roar."""
import numpy as np, math, json, sys
from scipy.signal import butter,sosfilt,fftconvolve
from cutlist import *
SR=48000; N=int((TOTAL/FPS+.3)*SR); R=np.random.default_rng(1); mus=np.zeros((N,2)); fx=np.zeros((N,2)); A=AT; HIT=json.load(open('hits.json'))
def flt(x,lo=None,hi=None,o=2):
    if lo: x=sosfilt(butter(o,lo,'high',fs=SR,output='sos'),x,axis=0)
    if hi: x=sosfilt(butter(o,hi,'low',fs=SR,output='sos'),x,axis=0)
    return x
def put(buf,x,t,g=1.,pan=0.):
    i=int(t*SR)
    if i<0: x=x[-i:]; i=0
    x=x[:max(0,N-i)]; x=x if x.ndim==2 else np.stack([x*math.cos((pan+1)*math.pi/4),x*math.sin((pan+1)*math.pi/4)],1)*1.2; buf[i:i+len(x)]+=x*g
t=lambda d:np.arange(int(d*SR))/SR
def env(d,a,r): q=t(d); return np.clip(q/a,0,1)*np.clip((d-q)/r,0,1)
def nz(d,ch=1): n=int(d*SR); return R.normal(size=(n,2) if ch==2 else n)
def brown(d): x=np.cumsum(nz(d,2),0); x=flt(x,22); return x/np.abs(x).std()/3
def slow(d,hz,lo=0.,hi=1.): n=int(d*hz)+4; k=R.random(n); q=t(d)*hz; i=q.astype(int); u=q-i; u=u*u*(3-2*u); return lo+(hi-lo)*(k[i]*(1-u)+k[i+1]*u)
hz=lambda m:440*2**((m-69)/12)
TAB={}
def saw(f,q,det=0.): # thirteen overtones from a table
    n=min(13,int(7000/f))
    if n not in TAB: TAB[n]=sum(np.sin(2*np.pi*k*np.arange(4096)/4096)/k for k in range(1,n+1)).astype(np.float32)
    return TAB[n][((f*(1+det)*q+R.random())*4096).astype(np.int64)&4095]
# --- metal ------------------------------------------------------------------------------------------------------------
def plate(f0,d,n=70,damp=5.,hard=.35,contact=.0009,crack=.5,top=9000):
    """A plate that is struck: the modes of a thin plate, each dying in its own time, pushed by a short contact."""
    q=t(d); a=R.uniform(.55,.9); M=sorted(((i*i+a*a*j*j)/(1+a*a),i,j) for i in range(1,14) for j in range(1,14)); x0,y0,x1,y1=R.uniform(.12,.88,4); x=np.zeros(len(q))
    for r,i,j in M[:n]:
        f=f0*r*R.uniform(.985,1.015)
        if f>top: break
        am=math.sin(i*math.pi*x0)*math.sin(j*math.pi*y0)*math.sin(i*math.pi*x1)*math.sin(j*math.pi*y1); push=1/(1+(f*contact*2.2)**2); k=damp*(1+(f/900)**1.15); m=int(min(len(q),7*SR/k)); x[:m]+=am*push*np.exp(-q[:m]*k)*np.sin(2*np.pi*f*q[:m]+R.random()*6)
    x/=np.abs(x).max()+1e-9; c=flt(nz(d),900,top)*np.exp(-q*240)+flt(nz(d),180,2600)*np.exp(-q*60)*.5; c/=np.abs(c).max(); y=x*(1-crack)+c*crack; return np.tanh(y*(1+2*hard))*np.clip(q/.0004,0,1)
def thud(d,f=48,g=1.): q=t(d); return (np.sin(2*np.pi*(f*q+f*.8*(1-np.exp(-q*22))/22))*np.exp(-q*6.5)+flt(nz(d),None,190)*np.exp(-q*12)*2.0)*g
def through(x,hi): return flt(x,26,hi,3) # what is left of a sound behind a lot of steel
def scrap(d,n,g=1.): # splinters that fall about
    x=np.zeros(int(d*SR))
    for a in np.sort(R.exponential(d*.28,n)):
        if a<d-.3: p=plate(R.uniform(900,2600),.28,26,16,.1,.0002,.25,14000); i=int(a*SR); x[i:i+len(p)]+=p*R.uniform(.1,1)*math.exp(-a/d*2.2)
    return x*g
def boom(d=3.2,f=46,g=1.): q=t(d); return (np.sin(2*np.pi*(f*q+34*(1-np.exp(-q*16))/16))*np.exp(-q*1.7)+flt(nz(d),None,160)*np.exp(-q*5)*2.2)*g
def drum(f=70,g=1.): q=t(.7); return (np.sin(2*np.pi*(f*q+60*(1-np.exp(-q*40))/40))*np.exp(-q*8)+flt(nz(.7),200,1800)*np.exp(-q*38)*.5)*g
def whoosh(d=1.4,g=1.,hi=2600): q=t(d); return flt(nz(d),140,hi)*np.exp(-((q-d*.62)/(d*.2))**2)*g
def rise(d,g=1.): q=t(d); k=q/d; f=180*2**(k*2.4); return (flt(nz(d),500,7000)*k**2.6*.35+np.sin(2*np.pi*np.cumsum(f)/SR)*k**2*.10+np.sin(2*np.pi*np.cumsum(f*1.498)/SR)*k**2*.07)*g*np.clip((d-q)/.03,0,1)
def pad(notes,d,a=1.2,r=1.6,br=900):
    q=t(d); L=np.zeros(len(q)); Q=np.zeros(len(q))
    for m in notes:
        for j,dt in enumerate((-.0045,-.0017,.0015,.004)): s=saw(hz(m),q,dt); (L if j%2 else Q).__iadd__(s)
    return flt(np.stack([L,Q],1)/len(notes)/2,45,br)*env(d,a,r)[:,None]
def brass(notes,d,g=1.): q=t(d); x=sum(saw(hz(m),q,dt) for m in notes for dt in(-.005,-.002,.003,.006)); x=np.tanh(x/len(notes)*.9); lo=flt(x,30,420); hi=flt(x,30,2300); k=np.exp(-q*1.5); e=np.clip(q/.05,0,1)*np.exp(-q*.75)*np.clip((d-q)/.4,0,1); return (lo*(1-k*.7)+hi*k*.9)*e*g
def bell(m,d=4.5): q=t(d); return sum(np.sin(2*np.pi*hz(m)*k*(1+.0004*k*k)*q)*np.exp(-q*(.9+.55*k))/k**1.5 for k in range(1,7))*np.clip(q/.004,0,1)
def engine(d,g,a=.12,r=.7): return (flt(nz(d,2),28,150,3)*3+flt(nz(d,2),150,600)*.18)*env(d,a,r)[:,None]*slow(d,9,.8,1.1)[:,None]*g # felt in the hull
def gun(d,g,rate=52): # own gun through the hull: a growl, not single knocks
    x=np.zeros(int(d*SR)); p=through(plate(70,.12,20,30,.2,.002,.2),420); k=0.
    while k<d-.13: i=int(k*SR); x[i:i+len(p)]+=p*R.uniform(.75,1.1); k+=1/rate*R.uniform(.93,1.07)
    return x*env(d,.03,.10)*g
def puff(d,g): q=t(d); return flt(nz(d),320,3600)*np.clip(q/.02,0,1)*np.exp(-q*.6)*np.clip((d-q)/.16,0,1)*.16*g
def breath(d,g,up): q=t(d); return flt(nz(d),350,1900 if up else 1300)*np.sin(np.pi*(q/d)**(.8 if up else 1.25))**2*.15*g
def radio(t0,d): put(fx,flt(nz(d),600,2600)*(.25+slow(d,7,0,1))*env(d,.02,.05)*.035,t0,.8); [put(fx,flt(nz(.03),900,4000)*np.exp(-t(.03)*90),x,.28) for x in(t0-.04,t0+d)]
def radio_all():
    for c,s in zip(CUT,START):
        for tx,a,b,pl in c[4]:
            if pl=='radio': radio((s+a)/FPS,min(1.3,(b-a)/FPS-.1))
def main():
    X=lambda s,f:A[s]+f/FPS; burn=X('turn_b',60); blow=X('breakup2',13); quiet=A['entry']
    # 1. quiet beginning, a chord that opens, then people
    put(mus,pad((26,38),A['station']+1,2.6,1.2,300),0,.85); put(mus,pad((50,57,62),A['station']-1.2,2.6,1.4,700),1.3,.30); b0=A['station']; put(mus,boom(4,42),b0,.55)
    for m,t0,t1 in(((38,45,50,57,62,65),b0,A['ignition']),((34,46,53,58,62),A['ignition'],A['moonbase']),((36,48,55,60,64),A['moonbase'],A['concourse']),((41,48,53,57,60,64),A['concourse'],A['concourse']+2.4),((43,50,55,59,62,67),A['concourse']+2.4,A['fleets'])): put(mus,pad(m,t1-t0+.5,.5,.7,1500),t0,.50)
    k=0; tt=b0+.1
    while tt<A['fleets']-.6:
        for j,m in enumerate((74,69,77,76) if k<4 else (77,72,81,79)): q=t(1.7); put(mus,np.sin(2*np.pi*hz(m)*q)*np.exp(-q*3.2)*.12+np.sin(4*np.pi*hz(m)*q)*np.exp(-q*6)*.04,tt+j*.54,.9,(-.5,.5)[j%2])
        tt+=2.16; k+=1
    put(mus,rise(2.1),A['ignition']-.95,.6); ig=X('ignition',22); put(mus,boom(4,40),ig,1.0); put(fx,engine(2.0,.9),ig,.9); put(mus,boom(3,45),A['concourse'],.35)
    # the terrace: voices, birds, air under a wide roof, steps
    d=LEN['concourse']+.5; c=A['concourse']-.2; e=env(d,.35,.5)[:,None]; put(fx,flt(nz(d,2),200,900)*e*.045,c)
    for v in range(16): f=R.uniform(95,230); q=t(d); ph=2*np.pi*np.cumsum(f*(1+.10*(slow(d,3)-.5)))/SR; b=sum(np.sin(h*ph)/h**.7 for h in range(1,12)); b=flt(b,R.uniform(300,600),R.uniform(900,1900)); put(fx,b*np.clip(slow(d,5)*1.7-.55,0,1)*np.clip(slow(d,.8)*2-.7,0,1)*e[:,0],c,.021,R.uniform(-.9,.9))
    for v in range(9):
        b=R.uniform(2600,4600); t0=c+R.uniform(.3,d-.8); pn=R.uniform(-.9,.9)
        for j in range(R.integers(2,6)): q=t(.09); put(fx,np.sin(2*np.pi*np.cumsum(b*(1+.22*np.sin(q*70+j)))/SR)*env(.09,.02,.04),t0+j*.13,.030,pn)
    for j in range(8): put(fx,through(plate(160,.2,16,40,.1,.004,.5),900),c+.3+j*.56,.10,-.7+j*.15)
    for j,m in enumerate((86,91,98)): q=t(.9); put(fx,np.sin(2*np.pi*hz(m)*q)*np.exp(-q*5)*.05,X('concourse',16)+j*.11,.6)
    # 2. the fleets: a pulse that gets faster
    f0=A['fleets']; f1=X('turn_a',6); beat=60/118; tt=f0; k=0
    while tt<f1-.1:
        lvl=.35+.55*(tt-f0)/(f1-f0); put(mus,drum(58,lvl),tt,.9)
        if k%2 or tt>A['bridge_wide']: put(mus,drum(96,lvl*.5),tt+beat/2,.6,.35)
        for j in range(4): q=t(beat*.24); m=(38,38,41,38,38,45,43,41)[(k*4+j)%8]; put(mus,flt(saw(hz(m),q,.002),40,300+1500*(tt-f0)/(f1-f0))*np.exp(-q*9),tt+j*beat/4,.20*lvl+.05,(-.3,.3)[j%2])
        tt+=beat; k+=1
    for m,t0,t1 in(((26,38,50,53),f0,A['formation']),((29,41,48,56),A['formation'],A['bridge_wide']),((31,43,50,58),A['bridge_wide'],f1)): put(mus,brass(m,t1-t0+.3,1.),t0,.55); put(mus,pad(m,t1-t0+.3,.4,.3,800),t0,.3)
    put(mus,whoosh(1.6),A['formation']-.5,.35); radio_all()
    for k in range(6): q=t(.16); put(fx,np.sin(2*np.pi*880*q)*env(.16,.01,.05)*.10+np.sin(2*np.pi*1320*q)*env(.16,.01,.05)*.04,A['bridge_wide']+.2+k*.72,.45,.3)
    # 3. engines off. She drifts and turns: cold gas, the guns, somebody breathing, a heart
    put(fx,engine(X('turn_a',14)-A['bridge_wide'],.5,.4,.45),A['bridge_wide'],.6); put(fx,through(plate(55,1.6,40,3.,.1,.003,.1),700),X('turn_a',11),.35)
    put(fx,puff(1.15,1.),X('turn_a',18),.9,-.5); put(fx,puff(1.15,.7),X('turn_a',18),.9,.5); put(fx,puff(1.3,1.),X('turn_b',20),.9,.5); put(fx,puff(1.3,.7),X('turn_b',20),.9,-.5)
    for s,a,b in(('turn_a',2,40),('turn_a',46,84),('bridge_turn',4,30),('turn_b',4,20),('turn_b',30,54)): put(fx,gun((b-a)/FPS,.55),X(s,a),.55,R.uniform(-.3,.3))
    tt=X('turn_a',16); k=0
    while tt<burn-.6: put(mus,drum(44,.55+.03*k),tt,.9); put(mus,drum(40,.38+.03*k),tt+.22,.9); tt+=.92; k+=1
    for k in range(5): put(fx,breath(.62,1.,1),X('turn_a',20)+k*1.5,.75); put(fx,breath(.66,.8,0),X('turn_a',20)+k*1.5+.72,.75)
    q=t(burn-X('turn_a',10)); s=sum(saw(hz(m),q,dt) for m in(74,75) for dt in(-.003,.003))/4; put(mus,flt(s,500,2600)*np.clip(q/3,0,1)**1.5*np.clip((q[-1]-q)/.08,0,1)*(1+.4*np.sin(2*np.pi*7*q)),X('turn_a',10),.085); put(mus,pad((26,33,38),q[-1]+.2,1.5,.15,360),X('turn_a',10),.5); put(mus,rise(1.9,1.),burn-1.9,.75)
    put(mus,boom(4.5,38,1.3),burn,1.); put(fx,engine(A['chaos_wide']-burn+.3,1.2),burn,1.1)
    # 4. battle
    g0,g1=burn,blow; n=round((A['cheese_in']-g0)/(60/138)); beat=(A['cheese_in']-g0)/n; H=((38,50,53,57),(34,46,50,58),(41,48,53,57),(36,43,52,55)); tt=g0; k=0
    while tt<g1-.05:
        put(mus,drum(54,1.),tt,1.); put(mus,drum(88,.6),tt+beat*.5,.7,-.3); put(mus,drum(120,.5),tt+beat*.75,.6,.4)
        for j in range(4): m=H[k//4%4][0]+(0,12,0,7)[j]; q=t(beat*.24); put(mus,np.tanh(flt(saw(hz(m),q,.003),40,2200)*1.5)*np.exp(-q*7),tt+j*beat/4,.20,(-.4,.4)[j%2])
        if k%4==0: put(mus,brass(H[k//4%4],beat*4+.5,1.1),tt,.62); put(mus,boom(2,44),tt,.5)
        tt+=beat; k+=1
    for a in(A['chaos_wide'],A['chaos_in'],A['cheese_out2'],A['cheese_end2']): put(mus,whoosh(1.,1),a-.55,.40); put(mus,boom(2.6,40),a,.45)
    put(fx,gun(1.7,.6),A['chaos_wide']+.15,.55); put(fx,gun(1.5,.6,58),A['chaos_in']+.3,.55); [put(fx,through(plate(60,.9,40,6,.3,.002,.3),520),A['chaos_in']+x,.5,R.uniform(-.5,.5)) for x in(.35,.9,1.55,1.9)]
    # the great ship from outside: every hole at its picture, but only as it comes through the decks
    for s in('cheese_out2','cheese_end2'):
        last=-9
        for kd,x,z,r,f in sorted(HIT[s],key=lambda h:h[4]):
            if not 0<=f<LEN[s]*FPS: continue
            a=X(s,f); pn=max(-.8,min(.8,x/45))
            if kd==0 and a-last>.055: last=a; p=plate(R.uniform(62,120),.45,45,13,.3,.0016,.25); put(fx,through(p,R.uniform(380,800))+thud(.45,R.uniform(70,95),.22),a+R.uniform(0,.012),R.uniform(.16,.34),pn)
            if kd==1: put(fx,thud(1.3,46,1.),a,.55,pn); put(fx,through(plate(38,2.2,70,2.6,.4,.0012,.2),900),a,.62,pn)
            if kd==2: put(fx,boom(2.8,36,1.1),a,.85); put(fx,through(plate(27,3.5,90,1.5,.6,.002,.2),700),a+.02,.75,pn); put(fx,through(brown(2.5)[:,0]*np.exp(-t(2.5)*1.9),420),a,.5)
    # inside: sharp, near, in a narrow steel corridor; and then the air goes, and the sound with it
    d=LEN['cheese_in']; L=np.zeros((int((d+.1)*SR),2)); ir=nz(.55,2)*np.exp(-t(.55)*11)[:,None]; ir=flt(ir,160,7000); ir/=np.sqrt((ir**2).sum(0)); hs=sorted({round((f-16-8)/FPS,3):(kd,x) for kd,x,z,r,f in HIT['cheese_out2'] if -14<x<26 and -2.4<z<2.6}.items()); last=-1
    def inn(x,a,g,pn):
        i=int(a*SR); x=x[:max(0,len(L)-i)]; L[i:i+len(x),0]+=x*g*(1-pn)*.6; L[i:i+len(x),1]+=x*g*(1+pn)*.6
    for a,(kd,x) in hs:
        if not 0<=a<d or a-last<.07: continue
        last=a; near=1/(1+abs(x+10)/9); pn=R.uniform(-.7,.7); inn(plate(R.uniform(130,300),.5,80,15,.5,.00018,.55,14000),a,.35+.9*near,pn); inn(thud(.4,80,.7),a,.5*near+.15,0); inn(scrap(.9,int(4+9*near),.5),a+.05,.5*near+.1,-pn)
        if kd==1: inn(plate(70,1.4,120,5,.8,.00012,.5,15000),a,1.3,0); inn(thud(1.,44,1.3),a,1.,0)
    q=t(d+.1)[:len(L)]; w=np.zeros(len(q))
    for f_,g in((780,1.),(1130,.8),(1710,.5),(2450,.35)): # air through holes: noise that whistles
        ff=f_*(1.12-.35*q/d)*(1+.02*(slow(d+.1,6)[:len(q)]-.5)); ph=2*np.pi*np.cumsum(ff)/SR; nn=flt(nz(d+.1)[:len(q)],None,55)*9; w+=g*np.sin(ph+nn*.6)*np.abs(nn)
    w=w*.05+flt(nz(d+.1)[:len(q)],500,9000)*.30; L+=(w*np.clip(q/.45,0,1))[:,None]*.55; L+=np.stack([fftconvolve(L[:,c],ir[:,c])[:len(L)] for c in(0,1)],1)*.32
    for k in range(3): v=t(.3); i=int((.1+k*.52)*SR); y=(np.sin(2*np.pi*(620+k%2*130)*v)+.3*np.sin(2*np.pi*3*(620+k%2*130)*v))*env(.3,.01,.05)*.16; y=y[:len(L)-i]; L[i:i+len(y)]+=y[:,None]
    P=np.exp(-np.clip(q-.35,0,9)*1.35) # pressure
    dull=flt(L,None,380); mid=flt(L,None,1700); k=P[:,None]; L=L*np.clip(k*1.6-.6,0,1)+mid*(1-np.abs(k-.5)*2).clip(0,1)*.9+dull*(1-k)*.9; put(fx,L*(.30+.70*k),A['cheese_in'],1.7)
    # the blow
    put(mus,rise(1.3),blow-1.3,.9); put(mus,boom(5.5,34,1.5),blow,1.25); put(mus,brass((26,38,45,50,57,62),3.6,1.3),blow,.75); put(fx,flt(brown(3.4),28,420)*np.exp(-t(3.4)*1.3)[:,None],blow,.8); put(fx,through(plate(21,4.5,120,.9,.8,.003,.1),600),blow+.02,.9); [put(fx,through(plate(R.uniform(30,60),2.4,70,2.2,.4,.004,.1),520),blow+x,.45,R.uniform(-.7,.7)) for x in(.35,.8,1.2,1.75,2.3)]
    put(mus,pad((26,38,50,57),quiet-blow+.05,.1,.4,600),blow,.5)
    # 5. air. First a thread of sound, then a roar
    d=LEN['entry']+.35; q=t(d); g=np.clip(q/d,0,1)**1.25*np.clip((d-q)/.4,0,1); b=brown(d); hi=flt(nz(d,2),250,3200); x=flt(b,30,260)*1.1+hi*.17*slow(d,13,.45,1.1)[:,None]+flt(nz(d,2),3000,9000)*.035*(slow(d,24)**3)[:,None]; put(fx,x*g[:,None],quiet+.25,.95); [put(fx,through(plate(40,.8,40,7,.3,.003,.2),800),quiet+1+a,.22+.06*a,R.uniform(-.6,.6)) for a in(.3,.9,1.25,1.8,2.1)]
    put(mus,pad((38,45,50,57),LEN['entry']+.4,1.6,.5,520),quiet+.5,.42); put(mus,bell(74,4),quiet+.95,.22); put(mus,bell(69,4),quiet+2.2,.20,.3)
    ds=A['descent']; d=LEN['descent']; q=t(d+.3); near=1/(1+((q-3.3)/1.5)**2); x=(flt(brown(d+.3),35,900)*.9+flt(nz(d+.3,2),200,2600)*.13*slow(d+.3,17,.5,1.1)[:,None]); on=np.clip((q-1.5)/.5,0,1)*np.clip((d+.1-q)/.5,0,1); put(fx,x*((.10*np.clip((1.9-q)/.6,0,1)*np.clip(q/.15,0,1)+on*(.22+.75*near)))[:,None],ds,.85); put(fx,flt(nz(d-2.6),900,6000)*env(d-2.6,1.,.5)*.05,ds+2.6,.9) # wind, jets, dust
    for m,t0,t1 in(((34,46,53,58,62,65),ds,ds+2.4),((36,48,55,60,64,67),ds+2.4,A['landing'])): put(mus,pad(m,t1-t0+.5,.4,.6,1500),t0,.52); put(mus,bell(m[-1]+12,3),t0,.20); put(mus,boom(2.6,42),t0,.34)
    for j in range(8): put(mus,bell((77,74,70,74,79,76,72,76)[j],1.8),ds+.3+j*.6,.12,(-.5,.5)[j%2])
    # 6. a rock without air: only the own hull, the own breath
    la=A['landing']; put(mus,pad((26,38,45),LEN['landing']+LEN['eva']+.4,.6,.9,420),la,.42); put(fx,engine(3.35,.5,.05,.25),la,.5); put(fx,thud(1.4,42,1.),X('landing',84),.55); put(fx,through(plate(48,1.8,50,3.5,.2,.004,.1),600),X('landing',84),.4)
    for m,x in((62,.5),(69,1.3),(74,2.1),(72,2.9)): put(mus,bell(m),la+x,.28,(-.2,.2)[int(x)%2])
    ev=A['eva']; d=LEN['eva']; q=t(d); put(fx,(np.sin(2*np.pi*118*q)*.013+flt(nz(d),250,900)*.022)*env(d,.1,.3),ev,1.); [(put(fx,breath(.85,2.1,1),ev+.15+k*2.0,.85),put(fx,breath(1.,1.8,0),ev+1.15+k*2.0,.85)) for k in range(2)]; put(fx,through(plate(210,.5,30,16,.2,.002,.2),800),X('eva',30),.35); [put(fx,flt(nz(.02),1200,5000)*np.exp(-t(.02)*160),X('eva',f),g) for f,g in((46,.35),(50,.2),(52,.3))]; put(mus,bell(81,4),X('eva',53),.30); put(mus,bell(74,4),X('eva',53),.24); put(mus,pad((50,57,62,66),2.2,.9,.8,900),X('eva',50),.34)
    # 7. it grows
    gr=A['growth']; sa=A['saturn']; sy=A['system']; ri=X('system',RING)
    for i,(m,nn) in enumerate((((38,50,57,62,66),(74,78,81,78)),((43,50,59,62,67),(74,79,83,79)),((35,47,54,62,66),(74,78,83,78)),((45,52,57,61,64),(73,76,81,76)))):
        L_=(sa-gr)/4; t0=gr+i*L_; put(mus,pad(m,L_+1.,.5,.9,700+350*i),t0,.30+.07*i); put(mus,boom(2,45),t0,.14+.06*i)
        for j in range(8): put(mus,bell(nn[j%4]+(12 if j>3 else 0),1.6),t0+j*L_/8,.13+.025*i,(-.5,.5)[j%2])
        for j in range(4): put(mus,drum(62,.35),t0+j*L_/4,.25+.12*i)
    for m,t0,t1 in(((31,43,50,59,62,67),sa,sa+2.2),((33,45,52,57,61,64,69),sa+2.2,sy)): put(mus,pad(m,t1-t0+.5,.4,.6,1700),t0,.55); put(mus,bell(m[-1]+12),t0,.22)
    # 8. out over everything: each journey gets its tone, then the ring closes
    U=(ri-sy)/5; CH=((38,50,57,62,66),(35,47,54,62,66),(43,50,59,62,67),(40,47,55,59,64),(33,45,52,57,61,64))
    for i,m in enumerate(CH):
        t0=sy+i*U; put(mus,pad(m,U+.7,.5,.7,500+420*i),t0,.34+.06*i); put(mus,boom(2.4,44),t0,.20+.09*i)
        for j in range(8): put(mus,bell(m[2+(j*2)%(len(m)-2)]+12+12*(j%4==3),1.5),t0+j*U/8,.08+.022*i,(-.6,.6)[j%2])
        if i>1: [put(mus,drum(60,.4),t0+j*U/4,.3+.16*(i-2)) for j in range(4)]
    for f,m in((92,86),(108,90),(126,93),(158,98)): [put(fx,np.sin(2*np.pi*hz(m+x)*t(.8))*np.exp(-t(.8)*6)*.05,X('system',f-8)+y,.8,.3) for x,y in((0,0),(7,.10))]
    put(mus,rise(2.4,.8),ri-2.4,.75); d=TOTAL/FPS-ri; put(mus,boom(5,36,1.25),ri,1.15); put(mus,brass((38,45,50,54,57,62),4.4,1.),ri,.6); put(mus,pad((26,38,50,54,57,62,69),d,.15,3.6,1500),ri,.58); put(mus,bell(86,5),ri+.05,.18); [put(mus,bell(m,4.5),ri+.9+i*.55,.15,(-.3,.3)[i%2]) for i,m in enumerate((74,78,81,86))]
    # room, silence, level
    ir=nz(2.8,2)*np.exp(-t(2.8)*2.3)[:,None]; ir=flt(ir,180,5200); ir/=np.sqrt((ir**2).sum(0)); m=mus
    def duck(a,b,g,w=.08):
        k=np.ones(N); k[int(a*SR):int(b*SR)]=g; n=int(w*SR); from scipy.ndimage import uniform_filter1d; return uniform_filter1d(k,n)[:,None]
    P_=[(0,.34),(A['station']-.3,.5),(A['station'],.68),(A['ignition'],.85),(A['moonbase']+.5,.72),(A['concourse']+.4,.50),(A['fleets']-.3,.55),(A['fleets'],.72),(A['turn_a'],1.),(X('turn_a',14),.72),(burn-.05,.85),(burn,1.),(quiet,1.),(quiet+.1,.75),(A['descent'],.85),(A['landing'],.70),(A['eva'],.55),(X('eva',50),.62),(A['growth'],.68),(A['saturn'],1.),(A['saturn']+.4,.8),(A['system'],.72),(ri-.1,1.05),(ri,1.15),(TOTAL/FPS,1.)]
    m=m*np.interp(np.arange(N)/SR,[p[0] for p in P_],[p[1] for p in P_])[:,None]; m=m*duck(A['cheese_in']-.01,A['cheese_end2'],.22,.04); i0,i1=int(A['cheese_in']*SR),int((A['cheese_end2']+.05)*SR); lp=flt(m[i0:i1],None,420); q=np.linspace(0,1,i1-i0)[:,None]; k=np.clip(q*2.2-.3,0,1)*np.clip((1-q)*25,0,1); m[i0:i1]=m[i0:i1]*(1-k)+lp*1.5*k
    m=m*duck(quiet-.05,quiet+.35,.0,.06); wet=np.stack([fftconvolve(m[:,c],ir[:,c])[:N] for c in(0,1)],1); a,b=int((quiet-.05)*SR),int((quiet+.8)*SR); wet[a:b]*=np.linspace(1,0,b-a)[:,None]**2.4; F=fx*duck(quiet-.03,quiet+.2,.0,.05)
    x=flt(m+wet*.33+F,24); e=np.sqrt(sosfilt(butter(1,4,'low',fs=SR,output='sos'),(x**2).mean(1)).clip(1e-9)); x/=(1+np.maximum(0,e/.34-1)*.5)[:,None]; x=np.tanh(x*1.05); x*=.89/np.abs(x).max()
    end=int(TOTAL/FPS*SR); x[end-int(.8*SR):end]*=np.linspace(1,0,int(.8*SR))[:,None]; x[end:]=0
    import wave; w=wave.open('sound.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype('<i2').tobytes()); w.close()
    for c_ in CUT: a,b=int(A[c_[0]]*SR),int((A[c_[0]]+LEN[c_[0]])*SR); print(f"{c_[0]:12s} {A[c_[0]]:6.2f} s  rms {np.sqrt((x[a:b]**2).mean()):.3f}  fx/mus {np.sqrt((F[a:b]**2).mean()):.3f}/{np.sqrt((m[a:b]**2).mean()):.3f}")
if __name__=='__main__': import faulthandler; faulthandler.dump_traceback_later(20,repeat=True) if 'trace' in sys.argv else 0; main(); print(TOTAL/FPS,'s')
