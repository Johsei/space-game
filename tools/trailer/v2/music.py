"""Sample of the music, 36 s: lonely cellos, driving strings, a hopeful turn, the theme with everybody. D minor, 120 beats a minute, a bar is 2 s."""
import sys,time; from orch import *
B=.5; R=np.random.default_rng(5)
I={}
def inst(k):
    D=dict(vc=("Strings/Cello Section/susvib",.30,.7),vn=("Strings/Violin Section/susVib",-.42,.7),vns=("Strings/Violin Section/Spic",-.45,.7),va=("Strings/Viola Section/susvib",.12,.7),vas=("Strings/Viola Section/spic",.15,.7),vcs=("Strings/Cello Section/spic",.34,.7),cbs=("Strings/Solo Contrabass/Spic",.48,.6),cb=("Strings/Solo Contrabass/SusVib",.48,.6),hn=("Brass/F Horn/sus",-.22,.7),tb=("Brass/Tenor Trombone/sus",.32,.6),tbs=("Brass/Tenor Trombone/stac",.32,.6),tu=("Brass/Tuba/sus",.42,.6),tp=("Brass/Trumpet/sus",.10,.6),hp=("Strings/Harp",-.6,.7),fl=("Woodwinds/Flute/susvib",-.08,.5),ob=("Woodwinds/Oboe/Vib",.06,.5),pn=("Keys/Upright Nr1",.05,.8),gl=("Percussion/Glock",-.3,.5))
    if k not in I: I[k]=Inst(D[k][0],only='_mf_' if k=='pn' else None); I[k].at=D[k][1:]
    return I[k]
N_={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def m(n): a=n[0]; r=n[1:]; s=r.count('#')-r.count('b'); return N_[a]+s+12*(int(r.replace('#','').replace('b',''))+1)
S=Score(40)
def play(k,stem,n,beat,dur,vel=.7,g=1.,players=1,att=.02,rel=.22,loose=.010):
    """One note; several players stand a little apart in time, pitch and place."""
    i=inst(k); mi=m(n) if isinstance(n,str) else n; pan,wd=i.at
    for p in range(players): S.add(stem,i.note(mi,dur*B,min(.99,max(0,vel+R.uniform(-.06,.06))),att,rel,R.normal(0,5) if players>1 else R.normal(0,2)),beat*B+abs(R.normal(0,loose))+(.0 if p==0 else R.uniform(0,.022)),g*(.35+.65*vel)**1.4/players**.5*R.uniform(.93,1.07),np.clip(pan+(p-(players-1)/2)*.13,-.9,.9),wd)
def line(k,stem,notes,start,**a):
    t=start
    for n,d in notes:
        if n!='-': play(k,stem,n,t,d*1.04,**a)
        t+=d
def swell(stem,t0,t1,a,b): # dynamics by hand
    x=S.b[stem]; i,j=int(t0*B*SR),int(t1*B*SR); x[i:j]*=10**(np.linspace(a,b,j-i)[:,None]/20)
def perc(f,stem,beat,g=1.,pan=0.,rate=1.,cut=None,fade=.3):
    key=LIB+f; 
    if key not in PC: x=read(key); PC[key]=x[onset(x):]/np.abs(x).max()
    x=PC[key]
    if rate!=1: t=np.arange(int(len(x)/rate)-2)*rate; x=np.stack([map_coordinates(x[:,c],[t],order=1) for c in(0,1)],1)
    if cut: n=int(cut*SR); x=x[:n].copy(); q=int(fade*SR); x[-q:]*=np.linspace(1,0,q)[:,None]**1.5
    S.add(stem,x,beat*B+R.normal(0,.003),g,pan,.8)
PC={}; VP='VSCO 1 Percussion/drums/'
BD=[VP+'bass/bdrum_fff_1.wav',VP+'bass/bdrum_fff_2.wav',VP+'bass/bdrum_ff_1.wav']; GT=[VP+'other/ethnic/giant/mallet/EthnicLargeMallet_hit_ff_1.wav',VP+'other/ethnic/giant/mallet/EthnicLargeMallet_hit_ff_2.wav',VP+'other/ethnic/giant/mallet/EthnicLargeMallet_hit_f_1.wav']; TN=[VP+f'tenor/tenor_lower/tenor_{x}.wav' for x in('fff_1','fff_2','fff_3','ff_1','ff_2')]
def big(beat,g=1.): perc(BD[R.integers(3)],'drum',beat,1.*g,0,.92); perc(GT[R.integers(3)],'drum',beat,.9*g,-.2,.86); perc(TN[R.integers(3)],'drum',beat,.6*g,.25,.8)
def toms(bar,pat,g=1.):
    for j,c in enumerate(pat):
        if c!='.': v={'x':1.,'o':.55,'-':.30}[c]*g; perc(GT[R.integers(3)] if j%2==0 else TN[R.integers(5)],'drum',bar*4+j*.25,v*.75,(-.35,.35)[j%2],R.uniform(.96,1.0)); 
def cym(beat_end,length,g=1.):
    x=read(LIB+'VSCO 1 Percussion/varMetal/Cymbals/susp/susp_hit_softmall_ff.wav'); x=x[onset(x):]/np.abs(x).max(); n=int(length*SR); y=np.zeros((n,2)); 
    for t in np.arange(0,length-.03,.055): i=int((t+R.uniform(0,.012))*SR); k=min(n-i,int(1.4*SR),len(x)); y[i:i+k]+=x[:k]*(t/length)**2.4*R.uniform(.7,1)
    y[-int(.02*SR):]*=np.linspace(1,0,int(.02*SR))[:,None]; S.add('cym',y/np.abs(y).max(),beat_end*B-length,g,.2,.9)
def crash(beat,g=1.): perc('VSCO 1 Percussion/varMetal/Cymbals/clash/crash_hit_fff_loose.wav','cym',beat,.8*g,.1)
def osti(bar,ch,vel,g=1.,high=True):
    """Sixteenths, accents 3+3+2."""
    r,t,f=ch # bass, and two tones above
    for j in range(16):
        acc=j%8 in(0,3,6); v=vel*(1. if acc else .62); b=bar*4+j*.25; nn=(r+12,t,r+12,f,r+12,t,f,t)[j%8]
        play('vcs','osti',nn-12 if nn-12>=36 else nn,b,.20,v,g,rel=.10,loose=.006); play('vas','osti',nn,b,.20,v*.9,.8*g,rel=.10,loose=.006)
        if high: play('vns','osti',nn+12,b,.20,v*.85,.7*g,rel=.10,loose=.006)
        if acc: play('cbs','osti',r-12 if r-12>=28 else r,b,.3,v,1.1*g,rel=.14)
def chord(k,stem,notes,beat,dur,vel,**a): [play(k,stem,n,beat,dur,vel,**a) for n in notes]
def rolltimp(b0,b1,g):
    x=read(LIB+'Percussion/Timpani/Rolls/Timpani2_Roll_v5_rr1_Sum.wav'); x=x[onset(x):]; n=min(len(x),int((b1-b0)*B*SR)); y=x[:n]/np.abs(x[:n]).max()*np.linspace(.08,1,n)[:,None]**1.6; y[-800:]*=np.linspace(1,0,800)[:,None]; S.add('drum',y,b1*B-n/SR,g,.3,.7)
# ---- 1: bars 0-3, alone ------------------------------------------------------------------------------------------
T1=[('D3',1.5),('A3',2.5),('Bb3',1.5),('A3',.5),('F3',2),('C4',2),('A3',1),('G3',1),('G3',1),('E3',3)]
line('vc','solo',T1,0,vel=.62,att=.10,rel=.45); 
for bar,ch in enumerate((('D2','A3','D4','F4'),('Bb1','Bb3','D4','F4'),('F2','A3','C4','F4'),('C2','G3','C4','E4'))):
    play('cb','pad',ch[0],bar*4,4,.35,.9,att=.5,rel=.8); [play('va',"pad",n,bar*4,4,.30,.6,att=.6,rel=.8) for n in ch[1:3]]; [play('vn','pad',n,bar*4,4,.28,.55,att=.7,rel=.8) for n in ch[3:]]
    a=[m(ch[1]),m(ch[2]),m(ch[3]),m(ch[2])+12,m(ch[3])+12]; [play('hp','harp',a[j],bar*4+j*.5,2.5,.5,.8,rel=1.,att=0) for j in range(5)]
play('ob','wind','A4',14.,1,.4,.8,att=.08); play('fl','wind','D5',15.,1.4,.5,.8,att=.08,rel=.4)
cym(16,1.9,.8); rolltimp(12.5,16,.8)
# ---- 2: bars 4-8, under way ---------------------------------------------------------------------------------------
P=[(38,53,57),(38,53,57),(34,50,53),(36,52,55),(33,49,52)] # Dm Dm Bb C A
for k,ch in enumerate(P):
    bar=4+k; osti(bar,ch,.55+.09*k,1.,k>0); big(bar*4,.8+.06*k); toms(bar,('x..o..o.x..o.-o-','x..o..o.x.-o-oo-','x..x..o.x..x.-o-','x..x..x.x..x-oxo','x.xx.xx.xxxxxxxx')[k],.55+.10*k)
    br=[ch[0]-12 if ch[0]>=38 else ch[0]]; 
    for b in(0,1.5,3.): d=(1.4,1.4,.9)[int(b/1.5)]; [play('tb','low',n,bar*4+b,d,.72+.05*k,.9,players=2,att=.01) for n in(ch[0],ch[0]+12,ch[2]-12+0)]; play('tu','low',ch[0]-12 if ch[0]>=37 else ch[0],bar*4+b,d,.75,1.,att=.01)
line('hn','horn',[('D3',1.5),('A3',2.5),('D3',1.5),('A3',2.5),('Bb3',1.5),('A3',.5),('F3',2),('C4',2),('D4',1),('E4',1),('E4',2),('C#4',2)],16,vel=.72,players=3,att=.03,rel=.3)
line('vn','theme',[('-',8),('F5',4),('G5',4),('A5',4)],16,vel=.72,att=.08,rel=.35); line('va','theme',[('-',8),('D4',4),('E4',4),('E4',4)],16,vel=.7,att=.08,rel=.35)
cym(36,2.4,1.); rolltimp(32.5,36,1.)
# ---- 3: bars 9-12, hope: F C Dm Bb --------------------------------------------------------------------------------
H=[('F1','F2','A3','C4','F4'),('E2','C2','G3','C4','E4'),('D2','D2','A3','D4','F4'),('Bb1','Bb1','Bb3','D4','F4')]
big(36,.55); crash(36,.6)
for k,ch in enumerate(H):
    b0=36+4*k; play('cb','pad2',ch[1],b0,4,.5,1.,att=.15,rel=.6); play('vc','pad2',ch[1],b0,4,.5,.8,att=.15,rel=.6); [play('va','pad2',n,b0,4,.5,.7,att=.2,rel=.6) for n in ch[2:4]]; [play('hn','pad2',n,b0,4,.35,.5,players=2,att=.15,rel=.5) for n in ch[2:4]]
    a=[m(x) for x in ch[2:]]; seq=[a[0]+12,a[1]+12,a[2]+12,a[1]+12,a[0]+24,a[2]+12,a[1]+12,a[2]+12]
    for j in range(16): play('vns','arp',seq[j%8],b0+j*.25,.22,.34+.10*(j%4==0)+.05*k,.8,rel=.14,loose=.007); j%2==0 and play('hp','harp',seq[j//2%8]-12*(j//2%2),b0+j*.25,2,.55,.8,rel=.9,att=0)
    play('gl','glock',a[2]+24,b0,2,.5,.5,att=0,rel=.8)
line('fl','wind',[('C5',2),('A5',2),('G5',1.5),('F5',.5),('E5',2),('F5',2),('A5',1),('D6',1),('D6',1),('C6',1),('Bb5',2)],36,vel=.6,att=.06,rel=.35); line('vn','theme2',[('C5',2),('A5',2),('G5',1.5),('F5',.5),('E5',2),('F5',2),('A5',1),('D6',1),('D6',1),('C6',1),('Bb5',2)],36,vel=.62,att=.09,rel=.4)
line('ob','wind',[('A4',4),('C5',4),('A4',4),('F5',4)],36,vel=.45,g=.7,att=.08,rel=.35); line('hn','horn',[('-',8),('D3',2),('A3',2),('Bb3',2),('C4',2)],36,vel=.6,players=3,att=.06,rel=.35)
toms(12,'o..-..o.o.-oxoxx',.7); cym(52,3.,1.1); rolltimp(48.5,52,1.1); swell('arp',44,52,0,4)
# ---- 4: bars 13-17, all: Dm Bb F C | D ----------------------------------------------------------------------------
F=[(38,53,57),(34,50,53),(41,57,60),(36,52,55)]
big(52,1.2); crash(52,1.1)
for k,ch in enumerate(F):
    bar=13+k; osti(bar,ch,.85,1.,True); k and big(bar*4,1.05); big(bar*4+2.5,.6); toms(bar,('x..x..x.x..x.oxo','x..x..x.x..x.xxo','x..x..x.x..x.oxo','x.xx.xx.xxxxxxxx')[k],.85)
    [play('tb','low',n,bar*4,3.9,.85,.9,players=2,att=.02,rel=.3) for n in(ch[0]+12 if ch[0]<40 else ch[0],ch[1],ch[2])]; play('tu','low',ch[0] if ch[0]<40 else ch[0]-12,bar*4,3.9,.85,1.1,players=2,att=.02,rel=.3)
    [play('va','pad3',n,bar*4,4,.8,.8,att=.05,rel=.4) for n in(ch[1],ch[2])]; play('vc','pad3',ch[0]+12 if ch[0]<40 else ch[0],bar*4,4,.8,.9,att=.05,rel=.4); play('cb','pad3',ch[0]-12 if ch[0]-12>=28 else ch[0],bar*4,4,.8,1.,att=.05,rel=.4)
TH=[('D',1.5,0),('A',2.5,0),('Bb',1.5,0),('A',.5,0),('F',2,0),('C',2,1),('A',1,0),('G',1,0),('G',1,0),('C',1,1),('D',1,1),('E',1,1)]
for k,stem,o,pl,v in(('hn','horn',3,4,.95),('tp','trump',4,2,.85),('vn','theme',5,1,.9)): line(k,stem,[(n+str(o+u),d) for n,d,u in TH],52,vel=v,players=pl,att=.02,rel=.25)
line('tb','low2',[('D3',1.5),('A3',2.5),('Bb3',1.5),('A3',.5),('F3',2)],52,vel=.8,players=2,att=.02)
big(68,1.35); crash(68,1.3); perc('VSCO 1 Percussion/varMetal/Gong/gong_hit_ff.wav','cym',68,.7,-.2)
for k,stem,ns,pl,g in(('tb','low',('D2','A2','D3','F#3'),2,.9),('tu','low',('D1','D2'),2,1.1),('hn','horn',('A3','D4','F#4'),3,.8),('tp','trump',('D5','A4'),2,.9),('vn','theme',('D5','F#5','A5','D6'),1,.7),('va','pad3',('F#4','A4'),1,.8),('vc','pad3',('D2','A2','D3'),1,.8),('cb','pad3',('D2',),1,1.)): chord(k,stem,ns,68,5.2,.92,players=pl,g=g,att=.02,rel=1.1)
for j in range(20): play('vns','arp',(74,78,81,86)[j%4],68+j*.25,.22,.75-.018*j,.9,rel=.14)
rolltimp(68.2,73,.5); big(73.4,.0001)
# ---- balance: every group brought to a loudness, then the hall -----------------------------------------------------
LEV=dict(solo=-19,pad=-29,harp=-27,wind=-24,osti=-21,low=-20.5,low2=-24,horn=-19,theme=-20,theme2=-20.5,pad2=-25.5,arp=-26,glock=-33,pad3=-24,trump=-21,drum=-16.5,cym=-25)
DRY=dict(drum=.30,osti=.28,low=.34,solo=.55,wind=.5,harp=.5,theme=.42,theme2=.48,horn=.50,trump=.42,pad=.6,pad2=.55,pad3=.4,arp=.4,glock=.6,cym=.3,low2=.35)
if __name__=='__main__':
    dry=np.zeros((S.n,2)); wet=np.zeros((S.n,2)); part={}
    for k,x in S.b.items():
        lo=60 if k in('drum','low','pad','pad2','pad3','osti') else 130; x=sosfilt(butter(2,lo if k!='drum' else 32,'high',fs=SR,output='sos'),x,axis=0)
        if k in('horn','low','trump','low2'): x=x-.25*sosfilt(butter(1,(350,700),'band',fs=SR,output='sos'),x,axis=0)
        g=10**((LEV[k]-loud(x))/20); x=x*g; part[k]=x; dry+=x; wet+=x*DRY[k]
    w=Hall()(wet); w=sosfilt(butter(2,170,'high',fs=SR,output='sos'),w,axis=0); y=dry+.85*w
    sec=lambda a,b:round(loud(y[int(a*SR):int(b*SR)]),1); print('sections',sec(0,8),sec(8,18),sec(18,26),sec(26,34)); print({k:round(loud(v)) for k,v in part.items()})
    from scipy.ndimage import maximum_filter1d
    G=np.ones(S.n); tt=np.arange(S.n)/SR; G=10**(np.interp(tt,[0,7.5,8.2,17.5,18.5,25,26,40],[1.5,1.5,-1,1,1.5,1.5,1.5,1.5])/20); y=y*G[:,None]
    y*=10**((-12.5-loud(y))/20); e=np.sqrt(sosfilt(butter(1,6,'low',fs=SR,output='sos'),(y**2).mean(1)).clip(1e-9)); y/=(1+np.maximum(0,e/.30-1)*.35)[:,None]; pk=maximum_filter1d(np.abs(y).max(1),int(.004*SR)); gr=np.minimum(1,.84/np.maximum(pk,1e-9)); from scipy.ndimage import uniform_filter1d; y*=uniform_filter1d(gr,int(.004*SR))[:,None]; y=np.clip(y,-.89,.89)
    n=int(39.5*SR); y=y[:n]; y[-int(1.8*SR):]*=np.linspace(1,0,int(1.8*SR))[:,None]**1.5; import subprocess; subprocess.run(['ffmpeg','-v','error','-y','-f','f64le','-ac','2','-ar',str(SR),'-i','-','-c:a','pcm_s24le',HERE+'/music.wav'],input=y.tobytes(),check=True); print('OK',np.abs(y).max())
