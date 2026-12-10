# 小时流量机器学习模型

已接入真实 PyTorch LSTM、一维 CNN、XGBoost 和 scikit-learn SVR。新安江、HBV、HYMOD、GR4H仍使用原数值引擎。

## 操作

1. 数据管理导入空间和率定/验证场次，预览并确认数据。
2. 模型率定和验证选择模型。自动历史窗口先用训练组估计；也可先点击“估计训练组响应时间”核对。信号不足或响应触及搜索边界时，需要明确手动指定 lookback，不会伪造默认估计。
3. 参数面板默认折叠，只有一处。可修改历史窗口、训练轮数、树数量等超参数。点击“训练模型并验证”。当前按配置训练权重，**没有自动搜索超参数**。
4. 结果区按场次查看曲线、有效配对、汇总指标；可下载已训练模型。之后“复用已训练模型”只预测，不重新训练。
5. 在右侧告诉 DeepSeek 模型、数据位置、模拟时段；授权训练时调用 train_ml_model。询问原因用 inspect_result 读取现有证据，报告包含实际训练配置和输入条件。

## 响应窗口与输入

仅用训练组评价窗拟合非负降雨响应核，训练组流量减去该场10%分位基流近似值；以累计核权重95%的滞后加1小时作为建议窗口，另报告主响应滞后、搜索上限、训练拟合R²。这是统计输入响应近似，**不是严格的物理产流时间、汇流时间或可直接解释的流域常数**。多峰降雨、前期湿润、基流、PET调整均可能影响估计。搜索最长336小时，不保证涵盖极慢流域。

目标 Q(t)；输入为 P/PET[t−L+1:t]，即已知目标小时气象输入的历史模拟。历史Q选项增加 Q[t−L:t−1]，绝不输入 Q(t) 或未来Q。启用后属于依赖逐时实测Q的**滚动预测**，不能冒充无实测Q的整场开环预报。核验训练组输入时间不会触及预留验证评价时间。

窗口不跨场次，缺小时报错。缺滞后Q或历史不足的小时留空，不填零或插值；指标只用有效观测预测配对。训练组只取评价窗内目标，有效训练样本至少30。验证数据不进入窗口估计、标准化器、模型权重、早停或超参数选择。反复根据验证表现手动调参仍会破坏验证独立性。

LSTM最后时刻隐藏状态接线性层；CNN使用一维卷积、ReLU及线性回归头；两者Adam固定轮数、MSE训练。XGBoost平方误差目标，显示训练集RMSE；SVR用RBF核，显示标准化训练MSE。训练损失是训练拟合记录，**不代表验证表现**，四种损失曲线不应直接横向比较。

## 运行与保存

Node服务调用固定Python脚本，浏览器或DeepSeek不能提供执行脚本和输出路径。训练产物在服务端 `.local/ml/models/`，按浏览器工作区隔离；下载内容包括标准化器、超参数、权重/树/支持向量。未接受用户上传的pickle模型。SVR支持向量可能包含训练特征，训练模型也应视作私有资料。

本机需要Python3.11及CPU依赖。运行根目录“安装机器学习环境.cmd”；依赖放项目 `.local/ml/pythonlibs`，不含API密钥。也可用 HYDROLAB_PYTHON 指定解释器。当前电脑已有PyTorch/scikit-learn，XGBoost已装入项目私有目录。迁移其他电脑需安装依赖。训练模型在当前浏览器的试验记录中可恢复；清除浏览器数据或换浏览器后需要重新训练。服务端重启保留磁盘模型，但应保持同一浏览器工作区cookie。

每次仅一个ML任务，支持停止；SVR超过20000训练样本会明确提示计算预算限制，不自动抽样。文件夹导入不设置文件大小限制，数值计算请求最多64MiB；这不等于文件夹大小限制。云部署需Python及持久化磁盘，免费临时磁盘上的模型可能随重启丢失；本次不代表已更新公开链接。

## 算法接口

- [PyTorch LSTM](https://docs.pytorch.org/docs/stable/generated/torch.nn.LSTM.html)
- [PyTorch Conv1d](https://docs.pytorch.org/docs/stable/generated/torch.nn.Conv1d.html)
- [XGBoost Python接口](https://xgboost.readthedocs.io/en/stable/python/python_api.html)
- [scikit-learn SVR](https://scikit-learn.org/stable/modules/generated/sklearn.svm.SVR.html)

验证命令：`pnpm test`、`py -3.11 tests/ml_core_test.py`、`py -3.11 tests/ml_runner_test.py`、`pnpm build`。浏览器联调另有实际27场资料测试，DeepSeek协议测试与真实付费API调用分开记录。
