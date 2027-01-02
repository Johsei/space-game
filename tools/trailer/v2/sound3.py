"""The sounds under the music, and the mix. In space nothing is heard from outside: what there is comes through the own hull. Where there is air there is noise, and when the air goes the noise goes too."""
import sys,os; D_=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,D_); src=open(os.path.join(D_,'..','sound.py')).read(); src=src[:src.index('def main():')].replace('from cutlist import *','from cutlist3 import *').replace("json.load(open('hits.json'))","{}"); exec(src)
import subprocess
from scipy.ndimage import uniform_filter1d
X=lambda s,f:A[s]+f/FPS
def rows(): # the same holes as in siege.py
    R_=np.random.default_rng(3); P=[]
    def row(x0,z0,x1,z1,t0,t1,n):
        for i in range(n): q=i/n; P.append((0,x0+(x1-x0)*q+R_.normal()*.9,z0+(z1-z0)*q+R_.normal()*.7,R_.uniform(.10,.24),t0+(t1-t0)*q))
    row(74,5,44,-4,20,40,46); row(30,-7,-24,4,34,62,66); row(-22,8,26,6,58,84,56); row(70,-5,20,2,66,90,44); return P+[(1,x,z,r,t) for x,z,r,t in((56,2.,.75,30),(-8,-7.,.85,43),(21,3.5,.8,52),(64,-3.5,.9,60),(-17,1.5,.9,68),(26,-4.5,.8,76),(48,5.,.85,84))]+[(2,53,-1.5,3.3,47),(2,18.5,-2.5,3.9,70)]
def servo(d,f0,f1,g=1.): q=t(d); f=np.interp(q,[0,.12*d,.85*d,d],[f0*.5,f0,f1,f1*.4]); ph=2*np.pi*np.cumsum(f)/SR; return through((np.sin(ph)+.5*np.sin(2*ph+.4)+.3*np.sin(5*ph)+flt(nz(d),200,1500)*.25)*env(d,.06,.10),1100)*.22*g
def boot(g=1.,hi=2600): return flt(plate(R.uniform(150,210),.16,24,38,.2,.0016,.55,5000),90,hi)*g+thud(.16,80,.25)*g
def beep(f,d=.16,g=.1): q=t(d); return (np.sin(2*np.pi*f*q)+.4*np.sin(3*np.pi*f*q))*env(d,.01,.05)*g
def main():
    # air and hum
    d=LEN['opening']+1.; put(fx,brown(d)*env(d,1.5,1.)[:,None]*.10,0,.6); put(fx,boom(4,42),A['station'],.28); put(fx,flt(nz(LEN['station'],2),60,260)*env(LEN['station'],.4,.5)[:,None]*.05,A['station'])
    ig=X('ignition',18); put(fx,rise(1.3,.5),ig-1.3,.35); put(fx,boom(4,40),ig,.85); put(fx,engine(2.0,.9),ig,.8)
    # the terrace: voices, birds, steps; and the way that is drawn
    d=LEN['table']+.5; c=A['table']-.2; e=env(d,.35,.5)[:,None]; put(fx,flt(nz(d,2),200,900)*e*.045,c)
    for v in range(16): f=R.uniform(95,230); q=t(d); ph=2*np.pi*np.cumsum(f*(1+.10*(slow(d,3)-.5)))/SR; b=sum(np.sin(h*ph)/h**.7 for h in range(1,12)); b=flt(b,R.uniform(300,600),R.uniform(900,1900)); put(fx,b*np.clip(slow(d,5)*1.7-.55,0,1)*np.clip(slow(d,.8)*2-.7,0,1)*e[:,0],c,.022,R.uniform(-.9,.9))
    for v in range(8):
        b=R.uniform(2600,4600); t0=c+R.uniform(.3,d-.8); pn=R.uniform(-.9,.9)
        for j in range(R.integers(2,6)): q=t(.09); put(fx,np.sin(2*np.pi*np.cumsum(b*(1+.22*np.sin(q*70+j)))/SR)*env(.09,.02,.04),t0+j*.13,.026,pn)
    for j in range(8): put(fx,boot(1.,900),c+.3+j*.56,.05,-.7+j*.15)
    q=t(2.1); g_=np.clip(q/.3,0,1)*np.clip((2.1-q)/.3,0,1); [put(fx,np.sin(2*np.pi*np.cumsum(f*2**(q/2.1*.75))/SR)*g_*(1+.3*np.sin(2*np.pi*11*q))*a,X('table',18),.9,pn) for f,a,pn in((587,.016,-.3),(881,.011,.1),(1764,.006,.4))]
    for f,m in((16,81),(68,86)): [put(fx,np.sin(2*np.pi*hz(m+k)*t(1.1))*np.exp(-t(1.1)*5)*.055,X('table',f)+k*.008,.9,.15) for k in(0,7)]
    # the fleets, the bridge
    put(fx,engine(LEN['fleets']+LEN['formation'],.5,.2,.5),A['fleets'],.55); put(fx,whoosh(1.5,1.,900),X('fleets',50),.5,-.6); put(fx,whoosh(1.2,1.,900),X('formation',18),.6,.5)
    d=LEN['bridge_wide']+LEN['bridge_face']; put(fx,engine(d-.9,.55,.15,.5),A['bridge_wide'],.6); put(fx,flt(nz(d,2),150,700)*env(d,.1,.2)[:,None]*.035,A['bridge_wide']); [put(fx,beep(880),A['bridge_wide']+.25+k*.72,.55,.3) for k in range(5)]; put(fx,servo(.9,90,38,1.),X('bridge_face',20),.45); radio_all()
    # she turns
    T0=A['turn_a']
    for a,b,pn in((16,36,-.5),(74,90,.5)): put(fx,puff((b-a)/FPS+.1,1.),T0+a/FPS,.95,pn); put(fx,puff((b-a)/FPS+.1,.7),T0+a/FPS,.9,-pn)
    put(fx,puff(1.0,1.),X('turn_b',0),.9,.5)
    for k,(s,a) in enumerate((('turn_a',12),('turn_a',20),('turn_a',29),('turn_a',38),('turn_a',46),('turn_a',55),('turn_a',66),('turn_a',78),('bridge_turn',4),('bridge_turn',26),('turn_b',0),('turn_b',18),('turn_b',34),('turn_b',46),('turn_b',62),('turn_b',76))): put(fx,gun(.52,.6),X(s,a),.62,(-.45,.45,.15,-.2)[k%4])
    for s,f in(('turn_a',41),('turn_a',70),('turn_b',34),('turn_b',64)):
        for j in range(9): put(fx,through(plate(R.uniform(80,170),.5,50,11,.4,.0008,.3),1500)+thud(.5,82,.25),X(s,f)+j*.045+R.uniform(0,.01),.55,R.uniform(-.5,.5))
        put(fx,thud(1.1,46,1.),X(s,f)+.1,.5)
    for i in range(4): s,f=('turn_b',88+i*5-78); put(fx,thud(.5,58,.9),X(s,f),.5,(-.4,.4)[i%2]); put(fx,through(plate(64,.8,30,6,.2,.002,.2),600),X(s,f),.4,(-.4,.4)[i%2])
    for k in range(5): put(fx,breath(.62,1.,1),X('turn_a',20)+k*1.35,.6); put(fx,breath(.66,.8,0),X('turn_a',20)+k*1.35+.68,.6)
    [put(fx,beep(740,.10,.09),A['bridge_turn']+.1+k*.24,.6,-.3) for k in range(8)]
    bn=X('turn_b',29); put(fx,rise(.7,.5),bn-.7,.4); put(fx,boom(4.5,38,1.3),bn,.9); put(fx,engine(A['chaos_wide']-bn+.3,1.3),bn,1.15); put(fx,through(plate(33,2.5,60,2,.3,.004,.1),420),bn+.05,.5)
    # in the middle
    for k in range(6): put(fx,gun(.5,.6,50+4*(k%3)),A['chaos_wide']+.1+k*.62,.55,R.uniform(-.6,.6))
    for x in(.5,1.15,1.7,2.45,2.9,3.5,4.0,4.35): put(fx,through(plate(60,.9,40,6,.3,.002,.3),620)+thud(.9,48,.7),A['chaos_wide']+x,.48,R.uniform(-.6,.6))
    put(fx,whoosh(1.1,1.,1100),X('chaos_in',16),.6,-.5); put(fx,whoosh(1.1,1.,1100),X('chaos_in',36),.6,.6)
    # the great ship, heard through its decks
    for s,T_ in(('siege_out',0),('siege_end',-76)):
        last=-9
        for kd,x,z,r,f in sorted(rows(),key=lambda h:h[4]):
            f+=T_
            if not 0<=f<LEN[s]*FPS: continue
            a=X(s,f); pn=max(-.8,min(.8,x/60))
            if kd==0 and a-last>.05: last=a; put(fx,through(plate(R.uniform(66,130),.45,45,13,.3,.0016,.25),R.uniform(420,900))+thud(.45,R.uniform(70,95),.22),a+R.uniform(0,.012),R.uniform(.20,.38),pn)
            if kd==1: put(fx,thud(1.3,46,1.),a,.55,pn); put(fx,through(plate(38,2.2,70,2.6,.4,.0012,.2),900),a,.62,pn)
            if kd==2: put(fx,boom(2.8,36,1.2),a,.95); put(fx,through(plate(27,3.5,90,1.5,.6,.002,.2),700),a+.02,.85,pn); put(fx,through(brown(2.5)[:,0]*np.exp(-t(2.5)*1.9),420),a,.55)
        for k in range(int(LEN[s]/.55)): put(fx,gun(.42,.6,48),A[s]+.1+k*.55,.42,R.uniform(-.7,.7))
    # inside: near, sharp, a narrow passage of steel; at picture 55 the wall goes, and with the air goes the sound
    d=LEN['inside']; n=int((d+.1)*SR); L=np.zeros((n,2)); ir=nz(.55,2)*np.exp(-t(.55)*11)[:,None]; ir=flt(ir,160,7000); ir/=np.sqrt((ir**2).sum(0)); q=np.arange(n)/SR
    def inn(x,f,g,pn=0.):
        i=int(f/FPS*SR); x=x[:max(0,n-i)]; L[i:i+len(x),0]+=x*g*(1-pn)*.6; L[i:i+len(x),1]+=x*g*(1+pn)*.6
    for who,(st,ph,pn) in enumerate(((7.9,0,-.5),(8.2,3,-.2),(7.7,5,.2),(8.4,2,.35))): # running boots
        for k in range(int(112/st)): f=ph+k*st; near=.35+.65*min(1,f/(50+14*who)); f<112 and inn(boot(1.,4200),f,.34*near,pn)
    for k in range(7): inn(breath(.40,1.2,1),4+k*16,.9,-.15); inn(breath(.44,1.,0),13+k*16,.9,-.15)
    for k in range(10): v=t(.34); inn((np.sin(2*np.pi*(587 if k%2 else 440)*v)+.35*np.sin(6*np.pi*(587 if k%2 else 440)*v))*env(.34,.01,.05)*.17,2+k*11.6,.9,.1)
    for i in range(15): f=36+12*i/14; near=.5+.5*i/14; pn=.5-.5*i/14; inn(plate(R.uniform(150,320),.5,80,15,.6,.00018,.6,14000),f,1.15*near,pn); inn(thud(.3,90,.6),f,.5,0); i%3==0 and inn(scrap(.7,6,.5),f+1,.4,-pn)
    for i in range(10): inn(plate(R.uniform(150,320),.5,80,15,.6,.00018,.6,14000),66+i,1.,R.uniform(-.3,.5))
    for f,g in((55,1.),(62,1.25)): inn(plate(58,1.9,140,3.8,.9,.00012,.55,15000),f,1.7*g); inn(boom(2.4,40,1.2),f,1.2*g); inn(scrap(1.6,26,.8),f+1,.7*g,.2)
    w=np.zeros(n)
    for f_,g in((540,1.),(830,.8),(1290,.5),(2100,.3)): nn=flt(nz(d+.1)[:n],None,55)*9; w+=g*np.sin(2*np.pi*np.cumsum(f_*(1.25-.4*np.clip((q-2.3)/2,0,1)))/SR+nn*.6)*np.abs(nn)
    w=w*.05+flt(nz(d+.1)[:n],300,8000)*.55+flt(nz(d+.1)[:n],40,300)*1.2; L+=(w*np.clip((q-55/24)/.12,0,1)*np.exp(-np.clip(q-64/24,0,9)*.7))[:,None]*.6; L+=np.stack([fftconvolve(L[:,c],ir[:,c])[:n] for c in(0,1)],1)*.32
    P=np.exp(-np.clip(q-66/24,0,9)*1.9); dull=flt(L,None,300); mid=flt(L,None,1500); k=P[:,None]; L=L*np.clip(k*1.6-.6,0,1)+mid*(1-np.abs(k-.5)*2).clip(0,1)*.9+dull*(1-k)*.9; put(fx,L*(.22+.78*k),A['inside'],1.55)
    put(fx,servo(.36,60,95,1.),X('inside',101),.55); put(fx,thud(1.5,40,1.3),X('inside',109),1.15); put(fx,through(plate(44,2.2,80,2.6,.5,.0012,.3),900),X('inside',109),1.05); put(fx,breath(.5,2.0,1),X('inside',96),.8); put(fx,breath(.5,1.8,0),X('inside',108),.8)
    # it breaks
    for f,g in((2,.55),(7,.65),(12,.8)): put(fx,boom(2.,42,1.),X('breakup',f),g); put(fx,through(plate(40,1.8,80,3,.5,.0015,.2),800),X('breakup',f),g)
    bl=X('breakup',14); put(fx,boom(5.5,32,1.6),bl,1.25); put(fx,flt(brown(3.0),28,420)*np.exp(-t(3.0)*1.4)[:,None],bl,.9); put(fx,through(plate(21,4.2,120,.9,.8,.003,.1),600),bl+.02,1.); [put(fx,through(plate(R.uniform(30,60),2.0,70,2.2,.4,.004,.1),520),bl+x,.5,R.uniform(-.7,.7)) for x in(.35,.8,1.2,1.75)]; put(fx,whoosh(1.3,1.,1000),X('breakup',44),.6,.4)
    # a world with air. First machines fold away, then a thread of sound, then a roar
    en=A['entry']; put(fx,servo(.85,70,120,1.),en+4/24,.55,-.3); put(fx,servo(.68,110,66,1.),en+10/24,.5,.3); [put(fx,through(plate(f_,.6,40,7,.3,.002,.3),900)+thud(.6,62,.5),en+f/24,.55,pn) for f,f_,pn in((24,90,-.3),(27,75,.3))]; put(fx,puff(.4,1.),en+6/24,.6); put(fx,puff(.35,1.),en+32/24,.5)
    d=LEN['entry']+.3; q=t(d); g=np.clip((q-.9)/(d-.9),0,1)**1.15*np.clip((d-q)/.3,0,1); b=brown(d); hi=flt(nz(d,2),250,3200); x=flt(b,30,260)*1.2+hi*.20*slow(d,13,.45,1.1)[:,None]+flt(nz(d,2),3000,9000)*.04*(slow(d,24)**3)[:,None]; put(fx,x*g[:,None],en,1.05); [put(fx,through(plate(40,.8,40,7,.3,.003,.2),800),en+1.6+a,.2+.1*a,R.uniform(-.6,.6)) for a in(.3,.8,1.2,1.5,1.9,2.1)]
    ds=A['descent']; d=LEN['descent']+LEN['touchdown']*.25; q=t(d); td=LEN['descent']; near=np.interp(q,[0,1.6,3.2,td-.3,td,td+.5,d],[.16,.30,.70,1.,1.,.35,0]); x=(flt(brown(d),32,700)*1.0+flt(nz(d,2),180,2400)*.17*slow(d,17,.5,1.1)[:,None]+flt(nz(d,2),1500,7000)*.04*slow(d,31,.3,1.)[:,None]); put(fx,x*(near*np.clip(q/.1,0,1)*np.clip((d-q)/.25,0,1))[:,None],ds,.85); put(fx,servo(1.5,60,84,1.),ds+.4,.3); [put(fx,through(plate(85,.5,40,8,.3,.002,.3),1400),X('descent',f),.3) for f in(36,54)]
    tc=A['touchdown']; put(fx,thud(1.,44,1.2),tc+.08,.8); put(fx,through(plate(52,1.2,50,4,.3,.003,.2),900),tc+.1,.5); put(fx,flt(nz(2.6,2),900,6000)*(np.exp(-t(2.6)*1.5)*np.clip(t(2.6)/.05,0,1))[:,None]*.10,tc); put(fx,servo(.5,105,80,1.),tc-.05,.45); put(fx,thud(.6,66,1.)+through(plate(88,.6,50,7,.4,.0015,.4),2200),tc+11/24,.7,.1); d=LEN['touchdown']; put(fx,flt(nz(d,2),120,700)*env(d,.5,.4)[:,None]*.05*slow(d,1.2,.4,1.2)[:,None],tc)
    for who,(t0,pn) in enumerate(((.55,.1),(.95,.25))):
        for k in range(8): a=t0+k*.42; a<d-.2 and put(fx,boot(1.,1300),tc+a,.20,pn-.03*k)
    # a rock without air: only the own hull, the own breath
    la=A['landing']; put(fx,engine(3.35,.5,.05,.25),la,.55); put(fx,thud(1.4,42,1.),X('landing',84),.55); put(fx,through(plate(48,1.8,50,3.5,.2,.004,.1),600),X('landing',84),.4)
    ev=A['eva']; d=LEN['eva']; q=t(d); put(fx,(np.sin(2*np.pi*118*q)*.013+flt(nz(d),250,900)*.022)*env(d,.1,.3),ev,1.); [(put(fx,breath(.85,2.1,1),ev+.15+k*2.0,.85),put(fx,breath(1.,1.8,0),ev+1.15+k*2.0,.85)) for k in range(2)]; put(fx,through(plate(210,.5,30,16,.2,.002,.2),800),X('eva',30),.35); [put(fx,flt(nz(.02),1200,5000)*np.exp(-t(.02)*160),X('eva',f),g) for f,g in((46,.35),(50,.2),(52,.3))]
    # at home, at night: a fan, somebody breathing in sleep, and then into the picture
    ho=A['home']; d=LEN['home']; put(fx,flt(nz(d,2),90,420)*env(d,.3,.5)[:,None]*.030,ho); [(put(fx,breath(1.2,1.1,1),ho+.35+k*2.6,.42,.45),put(fx,breath(1.3,.9,0),ho+1.65+k*2.6,.42,.45)) for k in range(2)]; put(fx,whoosh(1.9,1.,1500),X('home',120)-1.5,.75); put(fx,rise(1.3,.5),X('home',120)-1.3,.35); put(fx,boom(4,38,1.),A['saturn'],.6); put(fx,engine(LEN['saturn'],.45,.1,.6),A['saturn'],.55)
    # out over everything
    ri=X('system',RING)
    for f,m in((92,86),(108,90),(126,93),(158,98)): [put(fx,np.sin(2*np.pi*hz(m+x)*t(.8))*np.exp(-t(.8)*6)*.05,X('system',f-10)+y,.8,.3) for x,y in((0,0),(7,.10))]
    put(fx,rise(2.2,.5),ri-2.2,.4); put(fx,boom(5,34,1.3),ri,.9)
    # the mix: music in front, and a little room under it where something is said or hit
    raw=subprocess.run(['ffmpeg','-v','error','-i',os.path.join(D_,'music2.wav'),'-f','f64le','-ac','2','-ar',str(SR),'-'],capture_output=True).stdout; m=np.frombuffer(raw).reshape(-1,2); m=np.concatenate([m,np.zeros((max(0,N-len(m)),2))])[:N].copy()
    P_=[(0,.95),(A['table'],.92),(A['fleets'],1.),(A['bridge_wide'],.95),(A['turn_a'],.92),(A['siege_out'],.90),(A['inside'],.85),(A['siege_end'],.95),(A['entry'],.95),(A['descent'],.95),(A['growth'],1.),(TOTAL/FPS,1.)]; m*=np.interp(np.arange(N)/SR,[p[0] for p in P_],[p[1] for p in P_])[:,None]
    F=flt(fx,26); G=np.ones(N)*.62
    for s,g in(('opening',.5),('table',.75),('bridge_wide',.8),('bridge_face',.8),('inside',.50),('turn_b',.44),('siege_out',.46),('breakup',.42),('entry',.75),('touchdown',.70),('landing',.8),('eva',.95),('home',.9),('system',.45)): a=int(A[s]*SR); G[a:a+int(LEN[s]*SR)]=g
    F=F*uniform_filter1d(G,int(.05*SR))[:,None]; en_=np.sqrt(np.maximum(0,uniform_filter1d((F**2).mean(1),int(.12*SR)))); duck=1-.30*np.clip((en_-.05)/.18,0,1); m*=uniform_filter1d(duck,int(.08*SR))[:,None]
    x=m+F; e=np.sqrt(sosfilt(butter(1,5,'low',fs=SR,output='sos'),(x**2).mean(1)).clip(1e-9)); x/=(1+np.maximum(0,e/.32-1)*.45)[:,None]; from scipy.ndimage import maximum_filter1d; pk=maximum_filter1d(np.abs(x).max(1),int(.004*SR)); x*=uniform_filter1d(np.minimum(1,.88/np.maximum(pk,1e-9)),int(.004*SR))[:,None]; x=np.clip(x,-.92,.92)
    end=int(TOTAL/FPS*SR); x[end-int(.8*SR):end]*=np.linspace(1,0,int(.8*SR))[:,None]; x[end:]=0
    import wave; w=wave.open(os.path.join(D_,'sound3.wav'),'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype('<i2').tobytes()); w.close()
    for c_ in CUT: a,b=int(A[c_[0]]*SR),int((A[c_[0]]+LEN[c_[0]])*SR); print(f"{c_[0]:12s} {A[c_[0]]:6.2f} s  all {20*np.log10(np.sqrt((x[a:b]**2).mean())+1e-9):6.1f}  fx {20*np.log10(np.sqrt((F[a:b]**2).mean())+1e-9):6.1f}  music {20*np.log10(np.sqrt((m[a:b]**2).mean())+1e-9):6.1f} dB")
if __name__=='__main__': main(); print(TOTAL/FPS,'s')
