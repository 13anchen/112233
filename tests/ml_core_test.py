import sys,unittest,copy
from pathlib import Path
from datetime import datetime,timedelta,timezone
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'server'))
import numpy as np
from ml_core import window_at,training_samples,estimate_response,fit_scalers
def event(start,group,n=600):
    rng=np.random.default_rng(42);p=(rng.random(n)<.12)*rng.uniform(1,10,n);q=np.full(n,5.)
    for lag,w in [(3,.5),(4,.3),(5,.2)]:q[lag:]+=p[:-lag]*w
    origin=datetime.fromisoformat(start).replace(tzinfo=timezone.utc)
    rows=[{'date':(origin+timedelta(hours=i)).isoformat().replace('+00:00','Z'),'p':float(p[i]),'e':.1,'q':float(q[i])} for i in range(n)]
    return {'id':group,'name':group,'group':group,'rows':rows,'evalStart':100,'evalEnd':550}
class CausalMLTests(unittest.TestCase):
    def setUp(self):self.events=[event('2020-01-01','calibration'),event('2021-01-01','validation')]
    def test_no_current_or_future_q(self):
        rows=self.events[0]['rows'];before=window_at(rows,20,6,True);rows[20]['q']=99999;rows[21]['q']=99999
        self.assertEqual(window_at(rows,20,6,True),before);rows[19]['q']=None;self.assertIsNone(window_at(rows,20,6,True))
    def test_validation_cannot_change_fit_or_response(self):
        x,y,_=training_samples(self.events,6,True);scale=fit_scalers(x,y);estimate=estimate_response(self.events,24)
        for r in self.events[1]['rows']:r.update(p=10000,e=200,q=99999)
        xx,yy,_=training_samples(self.events,6,True);self.assertTrue(np.array_equal(x,xx));self.assertTrue(np.array_equal(y,yy));self.assertEqual(scale,fit_scalers(xx,yy));self.assertEqual(estimate,estimate_response(self.events,24))
        self.assertEqual(estimate['peakLagHours'],3);self.assertEqual(estimate['lookback'],6)
    def test_no_cross_event_or_gap(self):
        self.assertIsNone(window_at(self.events[0]['rows'],2,24,False));self.events[0]['rows'][110]['date']=self.events[0]['rows'][109]['date']
        with self.assertRaisesRegex(ValueError,'窗口'):training_samples(self.events,6,False)
    def test_no_rain_cannot_invent_response(self):
        for r in self.events[0]['rows']:r['p']=0
        with self.assertRaisesRegex(ValueError,'不足'):estimate_response(self.events,24)
    def test_equivalent_timestamp_formats_cannot_hide_overlap(self):
        from ml_core import validate_events
        self.events[1]['rows']=copy.deepcopy(self.events[0]['rows'])
        for r in self.events[1]['rows']:r['date']=r['date'].replace('Z','+00:00')
        with self.assertRaisesRegex(ValueError,'泄漏'):validate_events(self.events)
if __name__=='__main__':unittest.main()
