"""The order of the trailer: shot, first picture, pictures, exposure, writing (text, from, to, place)."""
FPS=24
CUT=[('sunrise',0,104,1.25,[('The real Solar System.',34,98,'low')]),
('station',0,92,1.15,[('In real time.',24,86,'low')]),
('ignition',4,56,1.05,[]),
('moonbase',0,62,1.15,[('A ship of your own.',8,58,'low')]),
('concourse',0,110,1.35,[('Find a crew. Find a job.',26,104,'low')]),
('fleets',0,90,1.3,[]),('formation',0,56,1.3,[]),
('bridge_wide',0,62,1.55,[('ADA   I’ll take the left.',16,58,'radio')]),
('bridge_face',0,42,1.55,[('BEN   Engines off. Let her drift.',5,39,'radio')]),
('turn_a',0,88,1.3,[]),
('bridge_turn',0,48,1.5,[('ADA   Guns are still on them.',6,44,'radio')]),
('turn_b',0,114,1.3,[('BEN   Nose is around. Burn!',26,60,'radio')]),
('chaos_wide',0,52,1.25,[]),('chaos_in',0,58,1.25,[]),
('cheese_out2',0,100,1.2,[]),('cheese_in',0,40,1.9,[]),('cheese_end2',0,58,1.2,[]),
('breakup2',0,80,1.25,[('Your friends. Massive live battles.',28,77,'low')]),
('entry',0,86,1.2,[]),
('descent',0,120,1.25,[('Land on other worlds.',26,100,'low')]),
('landing',0,88,1.5,[('Claim a rock of your own.',18,84,'low')]),
('eva',0,100,1.35,[]),
('growth',0,156,1.4,[('Build an empire.',70,150,'low')]),
('saturn',0,106,1.5,[('It keeps going. Even while you sleep.',18,100,'low')]),
('system',8,422,1.,[('Go anywhere.',118,214,'low')])]
RING=262-8 # picture of the last shot in which the ring is closed
START=[]; n=0
for c in CUT: START.append(n); n+=c[2]
TOTAL=n
AT={c[0]:s/FPS for c,s in zip(CUT,START)}; LEN={c[0]:c[2]/FPS for c in CUT}
