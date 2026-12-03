const renderPage = (req, res, viewPath, options = {}) => {
    const { locals: extraLocals, ...rest } = options;
    res.render(viewPath, {
        title: 'Teco',
        description: '',
        icon: '',
        version: process.env.VERSION,
        layout: 'layouts/main',
        ...rest,
        ...(extraLocals || {})
    });
};

const renderStaticPage = (viewPath, options = {}) => (req, res) => renderPage(req, res, viewPath, options);

module.exports = { renderPage, renderStaticPage };
