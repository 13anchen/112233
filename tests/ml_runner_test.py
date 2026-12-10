import sys,json,subprocess,tempfile,unittest,copy
from pathlib import Path
from ml_core_test import event
root=Path(__file__).resolve().parents[1]
class RunnerTests(unittest.TestCase):
    def test_real_models_save_reload(self):
        events=[event('2020-01-01','calibration'),event('2021-01-01','validation')]
        settings={'lstm':dict(lookback=6,epochs=2,hidden_size=8,learning_rate=.01),'cnn':dict(lookback=6,epochs=2,channels=8,kernel_size=3,learning_rate=.01),'xgboost':dict(lookback=6,n_estimators=8,max_depth=3,learning_rate=.1),'svr':dict(lookback=6,C=10,epsilon=.1,gamma=.02)}
        with tempfile.TemporaryDirectory(prefix='hydrolab-ml-test-') as folder:
            def run(body):
                f=Path(folder)/'input.json';f.write_text(json.dumps(body),encoding='utf-8')
                p=subprocess.run([sys.executable,str(root/'server/ml_runner.py'),str(f)],capture_output=True,text=True,encoding='utf-8',timeout=90)
                messages=[json.loads(l) for l in p.stdout.splitlines() if l.startswith('{')]
                self.assertEqual(p.returncode,0,(messages,p.stderr));return messages[-1]['result']
            for kind,s in settings.items():
                with self.subTest(model=kind):
                    body=dict(action='train',model=kind,settings=s,events=events,includeQ=True,windowMode='manual',artifactDir=str(Path(folder)/kind),seed=42)
                    trained=run(body);self.assertFalse(trained['metadata']['validationUsedForFit']);self.assertEqual(trained['metadata']['trainingSamples'],450)
                    self.assertTrue((Path(folder)/kind/'model.zip').is_file())
                    reloaded=run(dict(body,action='predict'));self.assertEqual(trained['predictions'],reloaded['predictions'])
                    changed=copy.deepcopy(events)
                    for r in changed[1]['rows']:r.update(p=r['p']+10,e=5,q=r['q']*10)
                    altered=run(dict(body,events=changed,artifactDir=str(Path(folder)/(kind+'-changed-validation'))))
                    self.assertEqual(trained['metadata']['scale'],altered['metadata']['scale'])
                    self.assertEqual(trained['metadata']['history'],altered['metadata']['history'])
                    self.assertEqual(trained['predictions'][0],altered['predictions'][0])
            automatic=run(dict(action='train',model='svr',settings=settings['svr'],events=events,windowMode='auto',maxLag=24,artifactDir=str(Path(folder)/'auto'),includeQ=False))
            self.assertEqual(automatic['metadata']['settings']['lookback'],6)
            self.assertEqual(automatic['metadata']['windowEstimate']['peakLagHours'],3)
if __name__=='__main__':unittest.main()
