const {
	serverStart
} = require('@fsiaonma/elpis');  

// 启动 elpis 服务
module.exports = serverStart({
	name: 'ElpisDemo',
  icon: '/static/logo.png',
	homePage: '/view/project-list'
});
