# Third-party notices

## airGR

Reference sources are retained under `reference/airGR/` with their original author and reference notices. airGR is published under GPL-2. The GR numerical implementation in `src/engine/models.js` follows these equations and is distributed under the same GPL-2 terms. Original model authors include Charles Perrin; airGR contributors include Laurent Coron and Guillaume Thirel. See https://cran.r-project.org/package=airGR and https://github.com/cran/airGR .

The official source is the scientific reference; this application does not claim endorsement by INRAE or airGR authors. A copy of the GNU GPL version 2 text is included under `reference/airGR/COPYING`.

## Application dependencies

- React / React DOM — MIT.
- Three.js 0.187.0 — MIT. Bundled license served at `public/third-party/three-LICENSE.txt`.
- Proj4js 2.23.0 — MIT. Coordinate conversion uses the API documented at https://proj4js.org/ . License served at `public/third-party/proj4-LICENSE.txt`.
- @zip.js/zip.js 2.25.1 — BSD-3-Clause. License served at `public/third-party/zip.js-LICENSE.txt`.
- Vite / esbuild — MIT.
- Recharts — MIT.
- Lucide — ISC.
- Papa Parse — MIT.
- SheetJS Community Edition 0.20.3 — Apache-2.0, from its official CDN distribution.

These packages retain their own copyright and license notices in their distributions. Before redistributing a combined product, review the applicable compatibility and distribution requirements.

The reference video is user supplied and is not bundled into the deployed website. The design concept is generated for this project; all running controls, charts and results are native code.

## Additional hourly model references and parsers

- XinAnJiang: Zhao (1992), three-source formulations as documented in hydromodel, https://ouyangwenyu.github.io/hydromodel/models/xaj/ . The implemented hourly variant and initial conditions are explicitly documented in the application; numerical fixtures compare upstream production/free-water functions with the documented hourly routing.
- HYMOD: Boyle (2001), probability-distributed soil store and linear reservoir structure; reference implementation https://github.com/OuyangWenyu/hydromodel .
- HBV: soil/response structure described by Seibert and Vis (2012), https://doi.org/10.5194/hess-16-3315-2012 . Current application is a documented rainfall-only hourly variant.
- fflate — MIT; shpjs — MIT; Turf area — MIT. License notices remain in their distributions.
- NPZ reader follows NumPy NPY specification; it does not evaluate Python headers or execute pickle.

XGBoost 3.2.0 runtime wheel (project-private dependency): Apache-2.0, upstream https://github.com/dmlc/xgboost . License: public/third-party/XGBOOST-LICENSE.txt. PyTorch and scikit-learn are installed as Python dependencies, using their packaged license notices.
