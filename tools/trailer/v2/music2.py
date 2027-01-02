"""The music of the trailer, 110 s, 120 beats a minute. One tune for everything: three notes that climb and wait (D E A), and an answer that comes late, from far away."""
import os; src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'music.py')).read(); exec(src[:src.index('# ---- 1: bars')].replace('S=Score(40)','S=Score(112)'))
A=[('D4',1.5),('E4',.5),('A4',2),('C5',1.5),('B4',.5),('G4',2),('F4',1.5),('G4',.5),('A4',1),('E4',1),('D4',4)]
B_=[('D4',1.5),('E4',.5),('A4',2),('D5',1.5),('C5',.5),('A4',1),('C5',1),('B4',1.5),('C5',.5),('D5',2),('E5',4)]
def tune(k,stem,start,phrase,shift=0,beats=99,slow=1.,**a):
    t=start
    for n,d in phrase:
        if t-start>=beats*slow: break
        play(k,stem,m(n)+shift,t,d*slow*1.04,**a); t+=d*slow
def echo(t,shift=24,g=1.): # the same three notes, late and far off
    for j,(n,dt) in enumerate((('D4',0),('E4',.75),('A4',1.))): play('gl','echo',m(n)+shift,t+dt,2.,.40,.5*g,att=0,rel=1.); play('hp','echo',m(n)+shift-12,t+dt,2.,.45,.7*g,att=0,rel=1.)
def pad(ch,b,d,v=.35,g=1.,stem='pad',low=True,at=.5): # ch: bass, then three tones
    if low: play('cb',stem,ch[0],b,d,v,.9*g,att=at,rel=.8)
    for k,n in zip(('va','va','vn'),ch[1:]): play(k,stem,n,b,d,v*.9,.6*g,att=at*1.2,rel=.8)
def harpf(ch,b,d,v=.5,g=.8):
    a=[m(x) if isinstance(x,str) else x for x in ch]; s=[a[1],a[2],a[3],a[1]+12,a[2]+12,a[3]+12,a[2]+12,a[1]+12]
    for j in range(int(d*2)): play('hp','harp',s[j%8],b+j*.5,2.,v*(1 if j%4==0 else .8),g,rel=1.,att=0)
def brass(ch,b,d,v=.8,g=1.): # open chord, deep
    for n in(ch[0]+12 if ch[0]<36 else ch[0],ch[1],ch[2]): play('tb','low',n,b,d,v,.9*g,players=2,att=.015,rel=.25)
    play('tu','low',ch[0] if ch[0]<40 else ch[0]-12,b,d,v,1.1*g,att=.015,rel=.25)
def ost(b,beats,ch,v,g=1.,high=True):
    r,t,f=ch
    for j in range(int(beats*4)):
        acc=j%8 in(0,3,6); w=v*(1. if acc else .62); x=b+j*.25; nn=(r+12,t,r+12,f,r+12,t,f,t)[j%8]
        play('vcs','osti',nn-12 if nn-12>=36 else nn,x,.20,w,g,rel=.10,loose=.006); play('vas','osti',nn,x,.20,w*.9,.8*g,rel=.10,loose=.006)
        if high: play('vns','osti',nn+12,x,.20,w*.85,.7*g,rel=.10,loose=.006)
        if acc: play('cbs','osti',r-12 if r-12>=28 else r,x,.3,w,1.1*g,rel=.14)
def drums(b,pat,g=1.):
    for j,c in enumerate(pat):
        if c!='.': v={'x':1.,'o':.55,'-':.30}[c]*g; perc(GT[R.integers(3)] if j%2==0 else TN[R.integers(5)],'drum',b+j*.25,v*.75,(-.35,.35)[j%2],R.uniform(.96,1.0))
def hit(b,g=1.,c=0.): big(b,g); c and crash(b,c)
def trem(k,stem,n,b0,b1,v0,v1,g=1.): # bowed fast, growing
    N=int((b1-b0)*8)
    for j in range(N): play(k,stem,n,b0+j*.125,.14,v0+(v1-v0)*j/N,g,rel=.07,loose=.010)
def arps(b,beats,tones,v0,v1,g=1.):
    a=[m(x) if isinstance(x,str) else x for x in tones]; s=[a[0],a[1],a[2],a[1],a[0]+12,a[2],a[1],a[2]]; N=int(beats*4)
    for j in range(N): v=v0+(v1-v0)*j/N; play('vns','arp',s[j%8],b+j*.25,.22,v+.10*(j%4==0),.8*g,rel=.14,loose=.007); j%2==0 and play('vas','arp',s[(j//2+2)%8]-12,b+j*.25,.3,v*.9,.6*g,rel=.14)
Dm,G_,Bb,Am,F,C=(38,53,57),(43,50,55),(34,50,53),(33,52,57),(41,57,60),(36,52,55); D=(38,54,57)
c_=lambda ch,up=0:[ch[0],ch[1],ch[2],ch[1]+12+up]
# ==== 1, beats 0-34: one cello above the sleeping Earth; then others join ============================================
tune('vc','solo',.5,A,-12,vel=.62,att=.10,rel=.45)
for b,ch,d in((0,('D2','A3','D4','F4'),4.5),(4.5,('B1','G3','D4','G4'),4),(8.5,('Bb1','F3','Bb3','D4'),2),(10.5,('A1','E3','A3','C4'),2),(12.5,('D2','A3','D4','F4'),3.5)): pad(ch,b,d,.32)
harpf(('D2','A3','D4','F4'),2.5,2,.42); harpf(('B1','G3','B3','D4'),6.5,2,.42); echo(14.5,24,.9)
tune('hn','horn',16.5,B_,-12,beats=12,vel=.50,players=2,att=.06,rel=.45); tune('fl','wind',16.5,B_,12,beats=12,vel=.42,g=.8,att=.07,rel=.35); tune('vn','theme',20.5,B_[3:],0,beats=8,vel=.50,att=.10,rel=.4)
for b,ch,d in((16,('D2','A3','D4','F4'),4.5),(20.5,('F2','A3','C4','F4'),4),(24.5,('G2','B3','D4','G4'),4),(28.5,('A2','E4','A4','C#5'),5)): pad(ch,b,d,.40+.02*(b-16)/4,1.1); harpf(ch,b,d if b<28 else 3,.5,.8)
echo(18.5,24); line('vn','theme',[('E5',5.2)],28.5,vel=.62,att=.06,rel=.3); line('hn','horn',[('A3',2),('C#4',3)],28.5,vel=.6,players=3,att=.05,rel=.2)
arps(24.5,9.3,('D4','G4','B4'),.16,.55,.8); S.b['arp'][int(28.5*B*SR):int(28.5*B*SR)]=0
cym(34,2.6,1.1); rolltimp(29.5,34,1.0)
# ==== 2, beats 34-114: the fleets ==================================================================================
for k,(b,ch) in enumerate(((34,Dm),(38,G_),(42,Bb),(44,Am))): L=4 if k<2 else 2; ost(b,L,ch,.80); brass(ch,b,L*.97,.85); hit(b,1.1 if k==0 else .85,1.1 if k==0 else 0)
tune('hn','horn',34,A,-12,beats=12,vel=.92,players=4,att=.02,rel=.25); tune('vn','theme',34,A,0,beats=12,vel=.85,att=.03,rel=.25); tune('va','theme',34,A,-12,beats=12,vel=.8,att=.03,rel=.25)
for k,p in enumerate(('x..x..x.x..x.oxo','x..x..o.x..x.-o-','x.xx.xx.xxoxxxxx')): drums(34+4*k,p,.8)
# the bridge: everything held back, only the pulse
ost(46,8.5,Dm,.36,.8,False); [hit(46+x,g) for x,g in((0,.6),(3,.35),(4,.5),(7,.35),(8,.4))]; line('vc','pad2',[('D3',4),('Eb3',2),('D3',2.5)],46,vel=.45,att=.3,rel=.3); line('vn','pad2',[('A4',4),('Bb4',2),('A4',2.5)],46,vel=.32,g=.6,att=.4,rel=.3)
[play('hn','horn',n,b,d,.45,.7,players=2,att=.05,rel=.3) for n,b,d in((50,50,1.5),(52,51.5,.5),(57,52,2.4))]
# the turn
for k,(b,ch,L) in enumerate(((54.5,Dm,4),(58.5,Bb,3.5),(62,(33,52,55),4),(66,(33,52,57),2))): ost(b,L,ch,.56+.08*k,1.,k>0); hit(b,.8+.05*k); brass(ch,b,1.3,.75); brass(ch,b+1.5,1.2,.7,.9); L>=3.5 and brass(ch,b+3,.45,.75,.9); drums(b,('x..o..o.x..o.-o-','x..o..o.x.-o-o','x..x..o.x..x.-o-','x.xxx.xx')[k],.62+.07*k)
tune('tb','low2',54.5,[('D3',1.5),('E3',.5),('A3',2),('C4',1.5),('Bb3',.5),('G3',1.5),('F3',1.5),('G3',.5),('A3',2)],0,vel=.8,players=3,att=.02,rel=.2)
line('vn','theme',[('F4',3),('E4',1),('D5',3.5),('E5',4),('C#5',1),('E5',1.1)],54.5,vel=.72,att=.06,rel=.2); cym(68.25,2.2,1.); rolltimp(64,68.1,1.)
b=68.25; hit(b,1.35,1.1)
for k,(ch,L) in enumerate(((Dm,4),(G_,3.5))): ost(b,L,ch,.9); brass(ch,b,L*.97,.92); k and hit(b,1.); drums(b,('x.xx.xx.x.xx.xxx','x.xx.xx.x.xxxx')[k],.9); b+=L
tune('hn','horn',68.25,A,-12,beats=7.4,vel=.97,players=4,att=.015,rel=.2); tune('tp','trump',68.25,A,0,beats=7.4,vel=.85,players=2,att=.015,rel=.2); tune('vn','theme',68.25,A,12,beats=7.4,vel=.85,att=.02,rel=.2)
# in the middle of it
for k,(b,ch,L) in enumerate(((75.67,Bb,2.33),(78,C,2),(80,Dm,2.5),(82.5,(37,52,57),2.5))): ost(b,L,ch,.88); brass(ch,b,1.1,.9); brass(ch,b+1.5,.8,.85); hit(b,1.05,.7*(k%2==0)); drums(b,'x.xx.xx.xx'[:int(L*4)],.95)
line('hn','horn',[('F4',1.5),('G4',.5),('Bb4',.33),('G4',1.5),('E4',.5),('F4',1.5),('E4',1.),('E4',1.5),('A4',1.)],75.67,vel=.9,players=4,att=.015,rel=.2); line('vn','theme',[('D5',2.33),('E5',2),('F5',2.5),('A5',2.5)],75.67,vel=.85,att=.03,rel=.2); line('tp','trump',[('D4',1.5),('E4',.5),('F4',.33),('E4',2),('D4',1.5),('E4',1),('E4',1.5),('C#5',1)],75.67,vel=.8,players=2,att=.015,rel=.2); cym(85,1.8,1.)
# the great ship takes it: blows without a rest
for k in range(8): b=85+k; ch=((38,50,57),(38,51,57),(37,50,55),(36,50,56))[k//2]; brass(ch,b,.55,.95); hit(b,1.15 if k%2==0 else .75,.8*(k==0)); k%2 and brass(ch,b+.5,.35,.85,.8)
ost(85,8,(38,51,57),.85,.9); trem('vns','osti',81,85,93,.5,.85,.5); trem('vns','osti',82,87,93,.4,.8,.5); drums(85,'x.xxx.xxx.xxx.xxx.xxx.xxxxxxxxxx',.8)
[play('hn','horn',n,b,d,.95,.9,players=3,att=.02,rel=.2) for n,b,d in((62,85,1.4),(64,86.5,.5),(69,87,2),(63,89,1.4),(64,90.5,.5),(68,91,1.9))]
for b in(88.92,90.83): hit(b,1.5,1.2); hit(b+.1,1.1); play('tu','low',26,b,1.2,.95,1.3,players=2,att=.01,rel=.4)
# inside: a heart, bows on one tone; then the air is gone and so is the sound
[hit(93+2*k,.55) or hit(93.5+2*k,.28) for k in range(3)]; trem('vas','trem',62,93,97.7,.25,.6); trem('vas','trem',63,94.5,97.7,.2,.6); trem('vns','trem',81,95.5,97.7,.2,.65,.7); ost(93,4.5,Dm,.42,.7,False); cym(97.6,1.6,.9); hit(97.67,1.3,.8)
play('cb','void','D2',98,5,.35,1.,att=.5,rel=.8); play('vn','void','A5',98,4.6,.2,.5,att=.8,rel=.6); [hit(98.6+1.1*k,.42-.03*k) for k in range(4)]; [play('pn','piano',n,b,3,.3,.6,rel=1.,att=0) for n,b in((62,99),(64,99.75),(69,100))]
hit(102.2,1.,0); cym(103,.9,.8)
# it breaks: at beat 108.83 the neck goes
for k,(b,ch,L) in enumerate(((103,Dm,2),(105,Bb,2.67),(107.67,G_,1.16),(108.83,Dm,1.84),(110.67,G_,1.58))): ost(b,L,ch,.95); brass(ch,b,L*.9,.97); k!=2 and hit(b,1.2 if k<3 else 1.,.9*(k<2)); drums(b,'x.xxx.xxxxx'[:int(L*4)],1.)
tune('hn','horn',103,[('D4',1.5),('E4',.5),('A4',2.67),('C5',1.16),('D5',1.84),('B4',1.5)],0,vel=.97,players=4,att=.015,rel=.3); tune('tp','trump',103,[('D5',1.5),('E5',.5),('A5',2.67),('G5',1.16),('A5',1.84),('G5',1.5)],0,vel=.9,players=2,att=.015,rel=.3); tune('vn','theme',103,[('D5',1.5),('E5',.5),('A5',2.67),('C6',1.16),('D6',1.84),('B5',1.5)],0,vel=.9,att=.02,rel=.3)
hit(108.83,1.7,1.4); hit(108.95,1.2); perc('VSCO 1 Percussion/varMetal/Gong/gong_hit_ff.wav','cym',108.83,.9,-.2); hit(112.25,1.1,.7); [play(k,'low' if k in('tb','tu') else 'pad3',n,112.25,2.0,.85,1.,players=2,att=.015,rel=1.2) for k,n in(('tb',38),('tb',45),('tu',26),('cb',26),('vc',38))]; play('hn','horn','A4',112.25,1.8,.85,players=3,att=.02,rel=1.1)
# ==== 3, beats 114-167: another world, and then hope ==================================================================
play('cb','pad','D2',114,8,.4,1.,att=.8,rel=.6); play('vc','pad','D2',114,8,.4,.8,att=.8,rel=.6); trem('vas','trem',57,115,122,.10,.55,.9); trem('vns','trem',74,118,122,.10,.55,.6); rolltimp(117,122,1.2); [hit(114.5+2*k,.35+.1*k) for k in range(4)]; line('hn','horn',[('D3',1.5),('E3',.5),('A3',2),('C4',1.5),('B3',.5),('G3',1.9)],114,vel=.62,players=3,att=.05,rel=.3); cym(122,2.6,1.1)
# down between the mountains: the tune, for the first time in the light
H=[(122,('F2','A3','C4','F4'),4),(126,('G2','B3','D4','G4'),4),(130,('Bb1','D4','F4','Bb4'),2),(132,('C2','C4','E4','G4'),2),(134,('D2','A3','D4','F#4'),4)]
hit(122,1.1,1.1)
for b,ch,d in H:
    pad(ch,b,d,.62,1.3,'pad3',at=.12); play('vc','pad3',ch[0],b,d,.6,.8,att=.1,rel=.4); [play('hn','pad3',n,b,d,.5,.5,players=2,att=.1,rel=.4) for n in ch[1:3]]; harpf(ch,b,d,.6,.8); b<134 and hit(b,.6 if b>122 else 0.01)
arps(122,12,('F4','A4','C5'),.40,.5); S.b['arp'][int(126*B*SR):int(134*B*SR)]*=0
arps(126,4,('G4','B4','D5'),.42,.45); arps(130,2,('F4','Bb4','D5'),.45,.45); arps(132,2,('G4','C5','E5'),.45,.5); arps(134,4,('F#4','A4','D5'),.45,.2)
tune('hn','horn',122,A,0-12,vel=.85,players=4,att=.03,rel=.35); tune('vn','theme',122,A,12,beats=12,vel=.78,att=.05,rel=.4); tune('tp','trump',122,A,0,beats=12,vel=.55,players=2,att=.03,rel=.3); line('vn','theme',[('F#5',4)],134,vel=.6,att=.08,rel=.7); drums(122,'x..o..o.x..o....x..o..o.x..o..o.x...x...x.xxoxxx',.6)
# on foot
for b,ch,d in((138,('Bb1','D4','F4','A4'),4),(142,('F2','A3','C4','G4'),4),(146,('G2','B3','D4','A4'),4),(150,('D2','A3','D4','F#4'),4)): pad(ch,b,d,.40,1.,'pad2',at=.4); harpf(ch,b,d,.5,.9); play('gl','glock',m(ch[3])+24,b,2,.4,.5,att=0,rel=.9)
tune('fl','wind',138,B_,12,beats=12,vel=.55,att=.06,rel=.35); tune('ob','wind',142,[('A4',2),('C5',2),('D5',2),('B4',2)],0,vel=.42,g=.8,att=.07,rel=.35); echo(144.5,24); line('vc','solo2',[('D3',1.5),('E3',.5),('A3',2),('F#3',1.5),('E3',.5),('D3',1.5)],146,vel=.6,att=.08,rel=.5); echo(152,24)
# what becomes of it
for k,(b,ch,tn,d) in enumerate(((154,('Bb1','D4','F4','Bb4'),('F4','Bb4','D5'),4),(158,('C2','E4','G4','C5'),('G4','C5','E5'),4),(162,('D2','D4','F#4','A4'),('A4','D5','F#5'),5))):
    pad(ch,b,d,.5+.14*k,1.2,'pad3',at=.15); play('vc','pad3',ch[0],b,d,.55+.14*k,.8,att=.1,rel=.3); arps(b,d,tn,.36+.13*k,.48+.14*k); hit(b,.55+.25*k); [play('hn','pad3',n,b,d,.45+.15*k,.6,players=2,att=.1,rel=.3) for n in ch[1:3]]; k and brass((m(ch[0]),m(ch[1])-12,m(ch[2])-12),b,d*.97,.5+.2*k,.8)
tune('hn','horn',154,[('D4',1.5),('E4',.5),('A4',2),('G4',1.5),('E4',.5),('C5',2),('A4',1.5),('B4',.5),('E5',3)],-12,vel=.85,players=4,att=.03,rel=.25); tune('vn','theme',154,[('D5',1.5),('E5',.5),('A5',2),('G5',1.5),('E5',.5),('C6',2),('A5',1.5),('B5',.5),('D6',3)],0,vel=.8,att=.04,rel=.2); drums(154,'x...o...x...o...x..o..o.x..o..o.x.xx.xx.x.xxxxxxxxxx',.7); rolltimp(162,167,1.1); cym(167,2.8,1.1)
# ==== 4, beats 167-177: at home, at night: a piano, and the answer ======================================================
hit(167,.5)
for n,b,v in(('D4',167.75,.45),('E4',169.25,.42),('A4',169.75,.5),('C5',171.75,.46),('B4',173.25,.40),('G4',173.75,.46)): play('pn','piano',n,b,3.2,v,1.,att=0,rel=1.)
for n,b in(('D2',167.75),('A2',168.25),('F3',168.75),('D3',169.75),('G2',171.75),('D3',172.25),('B3',172.75),('D3',173.75)): play('pn','piano',n,b,3.2,.28,.7,att=0,rel=1.)
echo(171,24,.9); play('vn','pad','A5',169,7,.22,.5,att=1.5,rel=.8); play('va','pad','D4',171,5.5,.28,.6,att=1.5,rel=.8); cym(177,2.9,1.); rolltimp(173.5,177,.8); trem('vns','trem',69,174,177,.10,.5,.7)
# ==== 5, beats 177-205: and on, past Saturn, past everything ============================================================
hit(177,1.1,1.)
for b,ch,d in((177,Bb,3.5),(180.5,C,3.5)): ost(b,d,ch,.72,.9); brass(ch,b,d*.97,.75); pad([ch[0],ch[1]+12,ch[2]+12,ch[1]+24],b,d,.7,1.1,'pad3',at=.08); b>177 and hit(b,.9); drums(b,'x..x..o.x.xoxx',.7)
tune('hn','horn',177,[('F4',1.5),('G4',.5),('Bb4',1.5),('G4',1.5),('A4',.5),('C5',1.5)],-12,vel=.9,players=4,att=.03,rel=.2); tune('vn','theme',177,[('F5',1.5),('G5',.5),('Bb5',1.5),('G5',1.5),('A5',.5),('C6',1.5)],0,vel=.85,att=.04,rel=.2); cym(184,1.8,1.1)
for k,(b,ch,L) in enumerate(((184,Dm,4),(188,G_,4),(192,Bb,2),(194,F,2),(196,C,2),(198,(33,52,57),3),(201,(33,52,57),4))):
    ost(b,L,ch,.9); hit(b,1.25 if k==0 else 1.,1.2 if k==0 else .6*(k in(2,4))); brass(ch,b,L*.97,.92); pad([ch[0],ch[1]+12,ch[2]+12,ch[1]+24],b,L,.85,1.2,'pad3',at=.05); drums(b,{4:'x..x..x.x..x.oxo',2:'x.xx.xxx',3:'x.xx.xx.xxxx'}[L] if k<6 else 'xxxxxxxxxxxxxxxx',.85)
Z=[('D4',1.5),('E4',.5),('A4',2),('C5',1.5),('B4',.5),('G4',2),('F4',1.5),('G4',.5),('A4',1.),('C5',1.),('D5',1.5),('E5',.5),('C#5',3),('A4',1.5),('B4',.5),('E5',2)]
tune('hn','horn',184,Z,-12,vel=.97,players=5,att=.02,rel=.2); tune('tp','trump',184,Z,0,vel=.88,players=3,att=.02,rel=.2); tune('vn','theme',184,Z,12,vel=.92,att=.02,rel=.2); tune('va','theme',184,Z,0,vel=.85,att=.02,rel=.2); tune('tb','low2',184,Z,-24,beats=12,vel=.8,players=2,att=.02,rel=.2); arps(192,13,('A4','D5','F5'),.5,.8,.8); cym(205,4.2,1.4); rolltimp(200.5,205,1.4)
# ==== 6, beat 205: the ring is closed ===============================================================================
hit(205,1.6,1.5); perc('VSCO 1 Percussion/varMetal/Gong/gong_hit_ff.wav','cym',205,.8,-.2)
for k,stem,ns,pl,g in(('tb','low',(38,45,50,54),2,.9),('tu','low',(26,38),2,1.1),('hn','horn',(57,62,66),3,.8),('tp','trump',(74,69),2,.9),('vn','theme',(74,78,81,86),1,.7),('va','pad3',(66,69),1,.8),('vc','pad3',(38,45,50),1,.8),('cb','pad3',(26,),1,1.)): chord(k,stem,ns,205,5.6,.95,players=pl,g=g,att=.02,rel=1.4)
for j in range(22): play('vns','arp',(74,78,81,86)[j%4],205+j*.25,.22,.75-.025*j,.9,rel=.14)
rolltimp(205.2,210.5,.6); hit(207,.7); hit(209,.5)
# and far away somebody answers
play('cb','pad','D2',210,8,.35,1.,att=1.,rel=1.5); play('va','pad','A3',210,8,.28,.6,att=1.,rel=1.5); play('vn','pad','F#4',210,8,.25,.5,att=1.,rel=1.5)
for n,b,v in(('D4',211.5,.5),('E4',213,.46),('A4',213.5,.55)): play('pn','piano',n,b,4.5,v,1.1,att=0,rel=1.6)
play('pn','piano','D2',211.5,6,.35,.9,att=0,rel=1.6); play('pn','piano','F#3',213.5,5,.3,.7,att=0,rel=1.6); echo(215,24,1.1)
LEV=dict(solo=-17,solo2=-22,pad=-29,harp=-28,echo=-29,wind=-23.5,osti=-21.5,low=-20.5,low2=-24,horn=-18.5,theme=-19,pad2=-26.5,arp=-26,glock=-34,pad3=-24.5,trump=-20.5,drum=-16.5,cym=-25,trem=-25,void=-29,piano=-22)
DRY=dict(drum=.30,osti=.28,low=.34,solo=.55,solo2=.55,wind=.5,harp=.5,echo=1.2,theme=.42,horn=.50,trump=.42,pad=.6,pad2=.55,pad3=.4,arp=.4,glock=.7,cym=.3,low2=.35,trem=.4,void=.8,piano=.6)
if __name__=='__main__':
    END=219; dry=np.zeros((S.n,2),np.float32); wet=np.zeros((S.n,2),np.float32); part={}
    for k in list(S.b):
        x=S.b.pop(k); lo=60 if k in('drum','low','pad','pad2','pad3','osti') else 110; x=sosfilt(butter(2,lo if k!='drum' else 32,'high',fs=SR,output='sos'),x,axis=0)
        if k in('horn','low','trump','low2'): x=x-.25*sosfilt(butter(1,(350,700),'band',fs=SR,output='sos'),x,axis=0)
        l=loud(x); x=x*10**((LEV[k]-l)/20); part[k]=round(l); dry+=x; wet+=x*DRY[k]
    w=Hall()(wet); w=sosfilt(butter(2,170,'high',fs=SR,output='sos'),w,axis=0); y=dry+.85*w; del dry,wet,w
    # no air, no sound: between the breach and the door only what goes through the floor is left
    t0,t1=int(97.75*B*SR),int(102.1*B*SR); z=sosfilt(butter(2,420,'low',fs=SR,output='sos'),y,axis=0); e=np.interp(np.arange(S.n),[t0,t0+.25*SR,t1-.05*SR,t1],[0,1,1,0])[:,None]; y=y*(1-e)+(z*1.2+y*.18)*e
    cuts=[0,34,46,54.5,68.25,85,93,97.7,103,114,122,138,154,167,177,184,205,211]; print([ (c,round(loud(y[int(c*B*SR):int(d*B*SR)]),1)) for c,d in zip(cuts,cuts[1:]+[219])]); print(part)
    from scipy.ndimage import maximum_filter1d,uniform_filter1d
    want={0:-19.5,34:-12,46:-18,54.5:-13.5,68.25:-11,85:-11.5,93:-15.5,97.7:-22,103:-10.5,114:-17,122:-12.5,138:-18.5,154:-13,167:-22,177:-12,184:-10,205:-11,211:-22}
    g=[want[c]-loud(y[int(c*B*SR):int(d*B*SR)]) for c,d in zip(cuts,cuts[1:]+[219])]; X=[];Y=[]
    for c,d,v in zip(cuts,cuts[1:]+[224],g): X+=[c+.02,d-.10]; Y+=[v,v]
    G=10**(np.interp(np.arange(S.n)/SR/B,X,Y)/20); y=y*uniform_filter1d(G,int(.05*SR))[:,None]
    e=np.sqrt(sosfilt(butter(1,6,'low',fs=SR,output='sos'),(y**2).mean(1)).clip(1e-9)); y/=(1+np.maximum(0,e/.30-1)*.35)[:,None]; pk=maximum_filter1d(np.abs(y).max(1),int(.004*SR)); gr=np.minimum(1,.84/np.maximum(pk,1e-9)); y*=uniform_filter1d(gr,int(.004*SR))[:,None]; y=np.clip(y,-.89,.89)
    n=int(110*SR); y=y[:n]; y[-int(1.5*SR):]*=np.linspace(1,0,int(1.5*SR))[:,None]**1.5; import subprocess; subprocess.run(['ffmpeg','-v','error','-y','-f','f64le','-ac','2','-ar',str(SR),'-i','-','-c:a','pcm_s24le',HERE+'/music2.wav'],input=y.astype(np.float64).tobytes(),check=True); print('OK',np.abs(y).max(),[ (c,round(loud(y[int(c*B*SR):int(d*B*SR)]),1)) for c,d in zip(cuts,cuts[1:]+[219])])
