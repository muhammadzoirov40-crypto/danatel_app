"""100000 shots per case; prints win/save/miss/RTP."""
from __future__ import annotations
import random
from app.games.penalty_logic import resolve_shot, GOAL_X0,GOAL_X1,GOAL_Y0,GOAL_Y1

def sim(label, xy, speed, n=100000, win_prob=0.45):
    wins=saved=miss=0
    for _ in range(n):
        x,y=xy(); r=resolve_shot(x,y,speed,random.random() < win_prob)
        if r.outcome=="goal": wins+=1
        elif r.outcome=="saved": saved+=1
        else: miss+=1
    win=wins/n; sr=saved/n; mr=miss/n; rtp=win*2.0
    print(f"{label:22s} {speed:7s} win={win:.5f} save={sr:.5f} miss={mr:.5f} RTP={rtp:.5f}")
    return win,sr,mr,rtp

def main():
    cases=[
      ("centre",lambda:(0.5,0.5)),
      ("top corners",lambda:(random.choice([0.19,0.81]),0.26)),
      ("bottom corners",lambda:(random.choice([0.20,0.80]),0.75)),
      ("uniform goal",lambda:(random.uniform(GOAL_X0,GOAL_X1),random.uniform(GOAL_Y0,GOAL_Y1))),
      ("uniform area",lambda:(random.random(),random.random())),
    ]
    print("case                   speed    win_rate  save_rate miss_rate RTP")
    for speed in ("green","yellow","red"):
        for label,xy in cases: sim(label,xy,speed)

if __name__=="__main__": main()
