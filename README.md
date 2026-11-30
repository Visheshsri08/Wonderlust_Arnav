passport

npm i passport

npm i passport-local

npm i passport-local-mongoose   (as we are using local strategy)

{you can see passport docs and nodejs passport docs}


in package.json you have to mention engines in which you mention node version (if you are deploying on render)

error handling is required so that on wrong login credentials or wrong signup etc error dont show blank page of google or any lost page that error ocoured(server stops then we have to again restart it)

{  it is imp to add validations to your form else someone can submit them empty like in reviews we added validation in the form(client side)(by adding keyword required in form input fields we make it mandatory to fill and usjimg bootstrap needs-validation etc thing)    

but after this alos someone can submit empty forms by postman you can see because there is no frontend there and we applied restrictions on frontend therefrore our server is still not safe therefore we have to add server side validation also here  }





we use a library starability to represent ratings in stars on github


(extra point express have default error handler but we can also define our custom error handlers for this we use express error handling middleware)