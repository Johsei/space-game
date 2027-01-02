"""The order of the trailer, second version: shot, first picture, pictures, exposure, writing (text, from, to, place). Most cuts fall on a beat of twelve pictures."""
FPS=24
CUT=[('opening',0,104,1.3,[('The real Solar System.',34,98,'low')]),
('station',0,92,1.15,[('In real time.',22,86,'low')]),
('ignition',4,52,1.05,[]),
('moonbase',0,60,1.15,[('A ship of your own.',6,56,'low')]),
('table',0,100,1.3,[('Find a crew. Find a job.',22,94,'low')]),
('fleets',0,90,1.3,[]),('formation',0,54,1.3,[]),
('bridge_wide',0,60,1.55,[('ADA   I’ll take the left.',16,56,'radio')]),
('bridge_face',0,42,1.55,[('BEN   Engines off. Let her drift.',5,39,'radio')]),
('turn_a',0,90,1.3,[]),
('bridge_turn',0,48,1.5,[('ADA   Guns are still on them.',6,44,'radio')]),
('turn_b',0,116,1.3,[('BEN   Nose is around. Burn!',26,60,'radio')]),
('chaos_wide',0,52,1.25,[]),('chaos_in',0,60,1.25,[]),
('siege_out',0,98,1.2,[]),('inside',0,118,1.35,[]),('siege_end',0,56,1.2,[]),
('breakup',0,76,1.25,[('Your friends. Massive live battles.',26,73,'low')]),
('entry',0,96,1.2,[]),
('descent',10,108,1.2,[('Land on other worlds.',18,92,'low')]),
('touchdown',0,92,1.3,[]),
('landing',0,88,1.5,[('Claim a rock of your own.',18,84,'low')]),
('eva',0,96,1.35,[]),
('growth',0,156,1.4,[('Build an empire.',70,150,'low')]),
('home',0,120,1.5,[('Mobile and PC. One universe.',26,90,'low')]),
('saturn',31,84,1.5,[('It keeps going. Even while you sleep.',12,80,'low')]),
('system',10,420,1.,[('Go anywhere.',116,212,'low')])]
RING=262-10 # picture of the last shot in which the ring is closed
START=[]; n=0
for c in CUT: START.append(n); n+=c[2]
TOTAL=n
AT={c[0]:s/FPS for c,s in zip(CUT,START)}; LEN={c[0]:c[2]/FPS for c in CUT}
if __name__=='__main__': [print(f'{c[0]:12s} {s:5d} beat {s/12:7.2f}') for c,s in zip(CUT,START)]; print(TOTAL,(START[-1]+RING)/12)
